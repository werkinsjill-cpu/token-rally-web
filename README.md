# Token Rally Web

A two-player, read-only leaderboard for all-time Codex scores. The desktop host signs updates with Ed25519. The browser opens fixed-size AES-256-GCM encrypted packets locally. Each channel holds one ciphertext in memory and stops serving it after ten minutes without a host update. Restarting clears both channels. Remembered browsers reconnect as updates resume.

## Run

Use Node 22 or 24. Run `npm test` to exercise the service with temporary keys and fictional scores. Set `BOARD_PUBLIC_KEY` to the base64url-encoded raw 32-byte Ed25519 verification key for your host, then run `npm start`. Set the HTTP health check to `/healthz`. Port defaults to 10000. There are no production dependencies.

## Protocol

PUT /api/board with X-Rally-Signature containing an unpadded base64url Ed25519 signature of the ASCII body. The body is a 13-digit Unix millisecond timestamp, a period, a lowercase SHA-256 hex digest of the 32-byte viewer key, a period and a base64url encrypted packet. Use the timestamp and digest joined by a period as associated data. The packet contains a fresh 12-byte nonce, 512 bytes of ciphertext and a 16-byte tag. Space-pad the JSON before encrypting. See test.js for a complete synthetic example. Use an all-zero digest to clear the board.

POST /api/board with X-Rally-View set to the digest returns the last encrypted packet and timestamp. There is no route for profiles, project data, pairing or writing to a desktop computer. Treat viewer codes and private links as secrets. Avoid logging request headers and bodies. Lock the board before leaving a shared computer.

The independent /api/lifetime channel uses the same envelope with a different reader key and the prefix `lifetime-v1:` on both the signature input and associated data. Only the host desktop can provide its browser with that reader key. The payload contains a Codex account total and check time. The invitation only derives the shared channel key.

The trusted desktop flow passes read-only keys to a new browser tab using origin-scoped messaging and a one-time launch identifier. IndexedDB stores non-extractable decrypt-only keys for remembered sessions. Anyone using that browser profile can see the dashboard until Lock board clears the session. Use only trusted browsers and trusted deployments.

The desktop collector and private configuration are separate. The two bundled typefaces are distributed with their respective licenses.
