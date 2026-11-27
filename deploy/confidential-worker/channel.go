package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"io"
	"math/big"
	"net"
	"time"
)

const maxEvidence = 64 << 10
const maxBundle = 4 << 30

func guestCertificate() (tls.Certificate, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return tls.Certificate{}, err
	}
	template := x509.Certificate{SerialNumber: big.NewInt(1), NotBefore: time.Now(), NotAfter: time.Now().Add(2 * time.Hour)}
	der, err := x509.CreateCertificate(rand.Reader, &template, &template, &key.PublicKey, key)
	return tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key}, err
}

// Both parties derive this nonce locally from the same TLS 1.3 connection.
// A relay which terminates TLS cannot carry the attestation to its other connection.
func channelNonce(conn *tls.Conn, challenge []byte) (string, error) {
	state := conn.ConnectionState()
	key, err := state.ExportKeyingMaterial("EXPORTER-Harness-confidential-checks-v1", challenge, 32)
	return hex.EncodeToString(key), err
}

func handshake(ctx context.Context, conn *tls.Conn) error {
	if err := conn.SetDeadline(time.Now().Add(45 * time.Second)); err != nil {
		return err
	}
	return conn.HandshakeContext(ctx)
}

func digest(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func writeEvidence(w io.Writer, token []byte) error {
	if len(token) == 0 || len(token) > maxEvidence {
		return errors.New("invalid evidence size")
	}
	if err := binary.Write(w, binary.BigEndian, uint32(len(token))); err != nil {
		return err
	}
	_, err := w.Write(token)
	return err
}

func readEvidence(r io.Reader) ([]byte, error) {
	var length uint32
	if err := binary.Read(r, binary.BigEndian, &length); err != nil {
		return nil, err
	}
	if length == 0 || length > maxEvidence {
		return nil, errors.New("invalid evidence size")
	}
	token := make([]byte, length)
	_, err := io.ReadFull(r, token)
	return token, err
}

func localTunnel(addr string) bool {
	host, port, err := net.SplitHostPort(addr)
	return err == nil && port != "" && net.ParseIP(host).IsLoopback()
}
