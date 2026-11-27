package main

import (
	"context"
	"encoding/hex"
	"strings"
	"testing"

	"github.com/google/go-sev-guest/abi"
	"github.com/google/go-sev-guest/kds"
	"github.com/google/go-sev-guest/verify/testdata"
)

func TestRejectRecordedSNPReport(t *testing.T) {
	report, err := abi.ReportToProto(testdata.AttestationBytes)
	if err != nil {
		t.Fatal(err)
	}
	l := lease{Commit: strings.Repeat("a", 40), BundleDigest: strings.Repeat("b", 64), SNP: &snpPolicy{
		Product: "Milan", ChipID: hex.EncodeToString(report.ChipId), ReportID: hex.EncodeToString(report.ReportId),
		Measurement: hex.EncodeToString(report.Measurement), MinimumTCB: kds.TCBParts{SnpSpl: 5, UcodeSpl: 68},
	}}
	if !l.valid() {
		t.Fatal("invalid fixture policy")
	}
	if err = l.admitSNP(context.Background(), testdata.AttestationBytes, "new connection"); err == nil || !strings.Contains(err.Error(), "channel") {
		t.Fatal("recorded report accepted or wrong refusal")
	}
	l.SNP.Measurement = ""
	if l.valid() {
		t.Fatal("missing measurement accepted")
	}
	l.SNP.Measurement = strings.Repeat("0", 96)
	if l.valid() {
		t.Fatal("zero measurement accepted")
	}
}

func TestQuoteIncludesJobAndChannel(t *testing.T) {
	job := workload{strings.Repeat("c", 40), strings.Repeat("d", 64)}
	data := job.reportData("one")
	other := workload{job.Commit, strings.Repeat("e", 64)}
	if data == job.reportData("two") || data == other.reportData("one") {
		t.Fatal("quote did not bind lease input")
	}
}
