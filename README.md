# zshield-pro-plugin-github

GitHub Action for protecting mobile application binaries with Zimperium zShield Pro and downloading the protected output into the current workflow workspace.

Repository slug for remote usage:

```yaml
uses: Zimperium/zshield-pro-plugin-github@v0.1.0
```

## What The Action Does

The action performs this sequence:

1. Authenticates with the Zimperium console using an API client ID and secret.
2. Resolves the requested `team_name`.
3. Resolves the requested `group_name`, preferring a team-scoped group over a global group with the same name.
4. Uploads the application binary and protection request.
5. Polls the build until a protected artifact is ready.
6. Fetches the protected signed download URL.
7. Downloads the protected artifact and validates that it looks like a real archive.

## Supported Artifact Types

The action currently supports exactly these input artifact types:

- `.apk`
- `.aab`
- `.xcarchive.zip`

Unsupported file types fail before upload with a deterministic error.

The action requires `app_file` to resolve to exactly one file.

For iOS, the action enforces these zShield upload requirements before the file is submitted:

- upload format must be `.xcarchive.zip`
- the archive must contain a `.dSYM`
- only 64-bit ARM apps are supported
- the plugin validates this by checking the main app binary for `arm64` before upload

## Required Permissions

Generate an API key in the Zimperium console under Account Management -> Authorizations with permissions needed for zShield Pro protection operations.

Minimum permissions:

- App Protections - View
- App Protections - Manage

These credentials provide:

- `client_id`
- `client_secret`

## Inputs

| Input | Required | Description |
| --- | --- | --- |
| `console_url` | Yes | Full Zimperium tenant base URL such as `https://ziap.zimperium.com`. |
| `client_id` | Yes | Zimperium API client ID. |
| `client_secret` | Yes | Zimperium API client secret. |
| `app_file` | Yes | Path or glob for the mobile binary. Must resolve to exactly one `.apk`, `.aab`, or `.xcarchive.zip` file. |
| `team_name` | Yes | Team name to resolve before protection. |
| `group_name` | Yes | Policy group name. Team-scoped groups take precedence over global groups. |
| `app_protection_request` | No | Inline JSON protection payload. |
| `app_protection_request_file` | No | Path to a JSON file containing the protection payload. |
| `certificate_file` | No | Path to a `.der` certificate file. Used only when `signatureVerification` is enabled in the selected protection request. |
| `timeout_minutes` | No | Maximum wait time for build completion. Default: `60`. |
| `poll_interval_seconds` | No | Poll interval while waiting for build completion. Default: `15`. |
| `output_file` | No | Output filename for the downloaded protected artifact. Only the filename is used; path segments are ignored. |

## Protection Request Precedence

Protection settings are resolved in this order:

1. `app_protection_request_file`
2. `app_protection_request`
3. Built-in default request

This preserves the current runtime behavior of the action.

Default request:

```json
{
  "description": "CI zShield Pro protection",
  "signatureVerification": false,
  "staticDexEncryption": true,
  "resourceEncryption": true,
  "metadataEncryption": true,
  "codeObfuscation": false,
  "runtimeProtection": true,
  "autoScanBuild": true
}
```

When `signatureVerification` is `false`, `certificate_file` is ignored.

## Outputs

| Output | Description |
| --- | --- |
| `build_id` | zShield Pro build identifier. |
| `protected_file` | Local filename of the downloaded protected artifact. |
| `protected_url` | Signed download URL. This is treated as a secret output and must not be logged raw. |

## How To Implement

To use the public action in a customer repository:

1. Store the Zimperium API credentials in GitHub Actions secrets or variables.
2. Add a workflow step that references `Zimperium/zshield-pro-plugin-github@<tag-or-sha>`.
3. Pass a single supported artifact path through `app_file`.
4. Provide the target `team_name` and `group_name`.
5. Optionally provide a protection request inline or by file.
6. Upload or consume the `protected_file` output in later workflow steps.

Use a release tag or commit SHA in customer workflows. Do not depend on a branch name for production use.

Minimal example:

```yaml
- uses: Zimperium/zshield-pro-plugin-github@v0.1.0
  with:
    console_url: https://ziap.zimperium.com
    client_id: ${{ vars.Z_CLIENT_ID }}
    client_secret: ${{ secrets.Z_CLIENT_SECRET }}
    app_file: app/build/outputs/**/*.aab
    team_name: Apps
    group_name: Default Group
```

## Android Example

```yaml
jobs:
  protect-android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Protect Android app
        id: zshield
        uses: Zimperium/zshield-pro-plugin-github@v0.1.0
        with:
          console_url: https://ziap.zimperium.com
          client_id: ${{ vars.Z_CLIENT_ID }}
          client_secret: ${{ secrets.Z_CLIENT_SECRET }}
          app_file: app/build/outputs/**/*.aab
          team_name: Apps
          group_name: Default Group
          app_protection_request_file: .github/zshield-policy.json

      - name: Upload protected artifact
        uses: actions/upload-artifact@v4
        with:
          name: protected-android
          path: ${{ steps.zshield.outputs.protected_file }}
```

## iOS Example

```yaml
jobs:
  protect-ios:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4

      - name: Protect iOS app
        id: zshield
        uses: Zimperium/zshield-pro-plugin-github@v0.1.0
        with:
          console_url: https://ziap.zimperium.com
          client_id: ${{ vars.Z_CLIENT_ID }}
          client_secret: ${{ secrets.Z_CLIENT_SECRET }}
          app_file: build/**/*.xcarchive.zip
          team_name: Apps
          group_name: Default Group
          app_protection_request: |
            {
              "description": "CI iOS protection",
              "runtimeProtection": true,
              "autoScanBuild": true
            }

      - name: Upload protected artifact
        uses: actions/upload-artifact@v4
        with:
          name: protected-ios
          path: ${{ steps.zshield.outputs.protected_file }}
```

## Behavior Notes

- `team_name` and `group_name` are required inputs.
- If `group_name` matches both a team-scoped group and a global group, the team-scoped group is used.
- The action sanitizes logged signed URLs to avoid leaking the temporary signature.
- For iOS/iPadOS, only 64-bit ARM apps are supported.
- iOS uploads must be `.xcarchive.zip` files with a `.dSYM`.
- zShield protection applies only to the main app binary and does not extend to plugins or frameworks.
- The plugin currently validates the main app binary for `arm64` before upload.
- Download validation checks for obvious HTML/XML error responses, minimum size, and ZIP magic for `.apk`, `.aab`, and `.xcarchive.zip`.
- The downloaded output filename is derived from `output_file`, then the server-provided name, then the original input filename.
- Remote consumers must reference `Zimperium/zshield-pro-plugin-github@<tag-or-sha>`, not `zimperium/zshield-pro-action`.

## Contributor Workflow

```bash
npm ci
npm run lint
npm test
npm run build
npm run verify:dist
```

`verify:dist` rebuilds the action bundle and fails if `dist/index.js` is out of date.

## License

MIT
