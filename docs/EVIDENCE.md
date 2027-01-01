# Verify an ExitProof report offline

In database mode an admin can download JSON from the case report or `GET /api/cases/{id}/evidence`. The export includes scope, plan hashes, approval times, action states, checks, replacement milestones, results and gaps. IDs link records without exporting names, account emails, keys or raw provider responses. Keep the file private. Even opaque IDs and timings can identify a case.

The server accepts an optional Ed25519 private key in PEM format through the `EVIDENCE_SIGNING_KEY` environment variable. Supply it to the server at runtime through a secret manager. Do not put it in a file in the checkout or pass it to the verifier. A missing or empty setting produces an **unsigned** export with null signature and key ID. A malformed signing key fails the export.

On a machine with the repository, Node 22+ and dependencies already installed, obtain the trusted Ed25519 public key in SPKI PEM format through a separate trusted channel. Choose the key trusted for this issuer and signing period. Then run the following command without a service connection.

```sh
npm run evidence:verify -- evidence.json trusted-public.pem
```

Success prints the event count and final hash. Exit code 1 indicates a verification or file error, including an unsigned export. Exit code 2 indicates wrong arguments. Compare the case ID, generation time, simulation flag and scope with the report you expected. Retain prior verified exports separately to detect an older valid package being replayed.

## Format v1

* PostgreSQL updates a locked per-case head in the transaction that inserts each event. Existing events are numbered by creation time then UUID during migration. This establishes a baseline for legacy rows without attesting to their earlier integrity.
* Each digest is lowercase hex SHA-256 over UTF-8 PostgreSQL `jsonb_build_array(actor,details)::text`. The report exposes only this digest of the private fields. A recipient can check the links without reconstructing the withheld data.
* Start with 64 zero characters for the previous hash. Each event hash is lowercase hex SHA-256 of UTF-8 `JSON.stringify([caseId,seq,id,time,type,digest,previous])`. Sequence numbers start at 1. Time is UTC ISO 8601 with six fractional digits. Event IDs must be unique and each previous hash must match the preceding event hash.
* The signed object contains `format` equal to `exitproof.evidence.v1`, `algorithm` equal to `Ed25519`, `keyId`, `eventCount`, `finalHash` and `payload`. The key ID is lowercase hex SHA-256 over the public key's SPKI DER bytes.
* Sign UTF-8 JSON with no added whitespace. Sort object keys recursively by JavaScript UTF-16 code unit order. Preserve array order and use JavaScript JSON.stringify for keys and primitive values. Add the standard padded base64 `signature` field only after signing. Verification covers JSON values, so indentation and object member order may change.

A valid signature ties the package to the supplied key and detects changes to signed content, including shortened history. It cannot prove the original observations were correct, rule out omitted activity before signing, establish that the exporter was uncompromised or guarantee access remains closed. Review unknown results and coverage gaps separately.
