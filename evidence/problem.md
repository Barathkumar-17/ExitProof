# Why ExitProof is needed

Removing a person's account does not necessarily remove every way in that they set up.

## A deploy key outlives the person who added it

GitHub's documentation on [managing deploy keys](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys) says:

> If the user who created the deploy key is removed from the repository, the deploy key will still be active as it isn't tied to the specific user, but rather to the repository.

## Bulk member-level actions leave some credentials alone

GitHub's page on [credential types](https://docs.github.com/en/organizations/managing-programmatic-access-to-your-organization/github-credential-types) says of bulk member-level actions taken during an incident:

> They do **not** affect GitHub App installation access tokens, deploy keys, or `GITHUB_TOKEN`.

## What ExitProof does about it

It lists deploy keys, lets an admin choose which to delete, and reads the key list again afterwards. A key that is kept and cannot be attributed is reported as `unknown`, not `closed`.

## What we have not tested

We have not tested live whether an old key can still clone before or after its creator is removed. [The probe results](../docs/PROBE-RESULTS.md) mark those checks as not tested. The case above rests on GitHub's documentation.
