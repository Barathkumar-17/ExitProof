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

## What we tested live (and what remains untested)

On 1 January 2027, our [live old deploy-key test](live/README.md) confirmed this behavior on a private GitHub repository: after removing the test leaver from the organization (leaving them with `404` in both the browser and the GitHub API), the same read-only `old-laptop` deploy key still cloned the repository, and `added_by` stayed set to the leaver.

A **full live ExitProof case** has been run only in part: ExitProof deleted the old key, a separate read showed it was gone, and a [clone with the key](live/deleted-key-clone.png) was then refused. The case itself did not finish.

Six GitHub read routes that did not use the connected account earlier that day worked when retested at 17:52 IST, which made the live case possible. Produck also said it had fixed a `502` on removed members. We have not retested that.
