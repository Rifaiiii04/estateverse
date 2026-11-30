package panorama

import (
	"context"
	"image"
	"math/rand"
	"testing"
)

// handHeldBands builds the five-pass layout the web recorder produces, with per-pass heading offsets in degrees.
func handHeldBands(yawDeg [5]int) []BandInput {
	layout := [5][3]float64{{0, -21, 21}, {36, 15, 57}, {72, 51, 90}, {-36, -57, -15}, {-72, -90, -51}}
	inputs := make([]BandInput, len(layout))
	for i, b := range layout {
		inputs[i] = syntheticBand(b[0], b[1], b[2], image.Pt(yawDeg[i]*1024/360, 0), 1)
	}
	return inputs
}

// smearBand keeps only part of a strip's real texture, like a close ceiling recorded with doubled, blurred edges.
func smearBand(input BandInput, keep float64) BandInput {
	src := input.Image.(*image.RGBA)
	out := image.NewRGBA(src.Rect)
	rng := rand.New(rand.NewSource(7))
	for i := 0; i < len(src.Pix); i += 4 {
		for c := range 3 {
			out.Pix[i+c] = uint8(keep*float64(src.Pix[i+c]) + (1-keep)*float64(rng.Intn(256)))
		}
		out.Pix[i+3] = 255
	}
	return BandInput{input.Geometry, out}
}

// TestSweepBandHeadingDrift places a downward pass whose heading drifted 11° between turns at its true heading.
func TestSweepBandHeadingDrift(t *testing.T) {
	result, err := StitchBands(context.Background(), handHeldBands([5]int{0, 2, 3, 11, 14}))
	if err != nil {
		t.Fatalf("drifted pass rejected: %v", err)
	}
	if psnr := psnrAgainstScene(result.Panorama); psnr < 40 {
		t.Fatalf("drifted pass misplaced: PSNR %.2f dB", psnr)
	}
}

// TestSweepBandSmearedCeiling publishes a blurred ceiling cap that still has one clear match, but not a blurred wall pass.
func TestSweepBandSmearedCeiling(t *testing.T) {
	inputs := handHeldBands([5]int{})
	inputs[2] = smearBand(inputs[2], .35)
	upper, ceiling := placeBand(inputs[1]), placeBand(inputs[2])
	score, err := registerBand(upper, &ceiling)
	if err != nil || score >= minAlignmentScore {
		t.Fatalf("smeared ceiling should pass only through the polar tolerance: score %.3f, %v", score, err)
	}
	if _, err := StitchBands(context.Background(), inputs); err != nil {
		t.Fatalf("smeared ceiling rejected: %v", err)
	}
	inputs = handHeldBands([5]int{})
	inputs[1] = smearBand(inputs[1], .35)
	if _, err := StitchBands(context.Background(), inputs); err == nil {
		t.Fatal("a smeared wall pass must still be rejected")
	}
}
