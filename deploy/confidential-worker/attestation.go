package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"regexp"
)

// The controller reads this policy from the Mac's private lease enrollment.
type lease struct {
	SNP                  *snpPolicy
	Commit, BundleDigest string
}

func (l lease) valid() bool {
	return l.SNP != nil && l.SNP.valid() && regexp.MustCompile("^[0-9a-f]{40}$").MatchString(l.Commit) &&
		regexp.MustCompile("^[0-9a-f]{64}$").MatchString(l.BundleDigest)
}

// Stage the exact enrolled bytes on the trusted Mac. Replacing or editing the
// caller's bundle after hashing cannot change what the admitted guest receives.
func stageBundle(path, expected string) (*os.File, error) {
	input, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer input.Close()
	info, err := input.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() < 1 || info.Size() > maxBundle {
		return nil, errors.New("invalid bundle size")
	}
	file, err := os.CreateTemp("", "harness-lease-*")
	if err != nil {
		return nil, err
	}
	if err = os.Remove(file.Name()); err != nil {
		file.Close()
		return nil, err
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(file, h), io.LimitReader(input, info.Size()+1))
	if err != nil || n != info.Size() || hex.EncodeToString(h.Sum(nil)) != expected {
		file.Close()
		return nil, errors.New("bundle differs from lease")
	}
	if _, err = file.Seek(0, io.SeekStart); err != nil {
		file.Close()
		return nil, err
	}
	return file, nil
}
