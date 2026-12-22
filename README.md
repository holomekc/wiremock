# WireMock with GUI

Extends [WireMock](http://wiremock.org) with a graphical user interface

[![Release](https://img.shields.io/github/v/release/holomekc/wiremock)](https://github.com/holomekc/wiremock/releases)
[![Main](https://github.com/holomekc/wiremock/actions/workflows/build-and-test.yml/badge.svg)](https://github.com/holomekc/wiremock/actions/workflows/build-and-test.yml)
[![Docker Pulls](https://img.shields.io/docker/pulls/holomekc/wiremock-gui.svg)](https://hub.docker.com/r/holomekc/wiremock-gui/)
[![Docker Image Version](https://img.shields.io/docker/v/holomekc/wiremock-gui)](https://hub.docker.com/r/holomekc/wiremock-gui/)

## Key Features

- Mappings
  - A paginated list or folder view of all mappings
  - Search for mappings
  - Add / Edit / Remove new mappings
  - Add templates directly into mapping (Response Templating, Proxying, etc.)
  - Save / Reset / Remove all mappings
  - Reset all scenarios
  - Separated view improve readability
  - Test mapping
    - Allows to quickly test the mapping by sending http requests.
- Files
  - Upload, Download files
  - Create or edit files
- Matched
  - A paginated list of all requests which could be handled by Wiremock
  - Copy cUrl
  - Reset Journal
- Unmatched
  - A paginated list of all requests which could not be handled by Wiremock
  - Copy cUrl
  - Copy request to clipboard for new mapping creation
  - Copy SOAP to clipboard which understands not matched SOAP requests and help during creation
  - Reset Journal
- StateMachine (experimental)
  - A paginated list of all mappings which are part of a scenario
  - States are calculated automatically
  - Mappings are represented as links
  - Button on links allows to show mapping details
- Record/playback of stubs
  - Help to start recording or snapshot
- Auto refresh when mappings or requests changes

## Where do I find the GUI?

The gui is part of the Wiremock admin interface. Therefore, just open the following URL:

\<Wiremock baseUrl\>/__admin/webapp

## Login (optional)

By default the admin API and the GUI are open (or protected by `--admin-api-basic-auth`). With
`--admin-auth=session` WireMock gets user accounts and a login page instead:

| Option                         | Environment variable                | Description                                                         |
|--------------------------------|-------------------------------------|---------------------------------------------------------------------|
| `--admin-auth=session`         | `WIREMOCK_ADMIN_AUTH=session`       | Enables the login. Cannot be combined with `--admin-api-basic-auth` |
| `--admin-auth-dir=<dir>`       | `WIREMOCK_ADMIN_AUTH_DIR`           | Where `users.json`, `tokens.json`, `token-usage.json` and `secret.key` live. Default `<root-dir>/auth` |
| `--admin-auth-trust-proxy`     | `WIREMOCK_ADMIN_AUTH_TRUST_PROXY`   | Trust `X-Forwarded-For`/`-Proto`/`-Host` of a reverse proxy         |
| `--admin-auth-cors-origins=..` | `WIREMOCK_ADMIN_AUTH_CORS_ORIGINS`  | Comma separated origins allowed to call the admin API cross-origin  |

- **First start:** as long as no user exists, WireMock logs a one-time setup link
  (`.../__admin/webapp/setup#token=...`, valid 15 minutes, a restart creates a new one). Open it and create the
  first admin. There is no default password.
- **Roles:** `ADMIN` may do everything, `READ_ONLY` may only read mappings, requests, files etc. Users and API
  tokens are managed in the GUI under *Users*.
- **Scripts/CI:** create an API token in the GUI and send it as `Authorization: Bearer wmt_...`. Tokens need no
  CSRF header.
- **Unused tokens:** *Users* shows when each token was last used (`lastUsedAt`, exact to about a minute).
- Passwords are stored as Argon2id hashes, tokens only as SHA-256 hashes. Sessions are kept in memory (a restart
  logs everyone out) and expire after 12 hours without activity.
- **Two-factor login (optional, per user):** under *Settings > Account* every user can add an
  authenticator app (TOTP: 6 digits, 30 s). After the password the login then asks for a code; 10 one-time
  recovery codes are shown once when turning it on. Turning it off needs the password; admins can reset it for a
  user under *Users*. Users without it log in as before. The TOTP keys are stored AES-GCM encrypted with
  `secret.key` from the auth directory (created on first use, owner-only). This protects them if only
  `users.json` leaks, not if the whole directory does; deleting `secret.key` invalidates all TOTP setups.
- **New recovery codes:** in the same place, with the password (`POST /__admin/auth/totp/recovery-codes`); the old ones stop working.
- **Passkeys (optional, per user):** also under *Settings > Account*, several per user. A passkey logs in without
  user name, password and code; the password keeps working. They need https and a host name (no IP address), or
  `localhost`, and only work under the host name they were added for. Behind a proxy that changes the `Host`
  header use `--admin-auth-trust-proxy` (and let the proxy set `X-Forwarded-Host`). A password reset by an admin
  removes them. Only public keys are stored.
- Behind a TLS terminating proxy set `--admin-auth-trust-proxy` so the session cookie gets the `Secure` flag.
  Without `--admin-auth-cors-origins` the admin API only accepts same-origin browser calls.

## Folder view

Since 2.32.0.2

For mappings the folder view is selected by default. It is still possible to switch to the flat list view.

If mappings are stored on a drive in different directories, this structure will be extracted and mappings metadata will
be updated automatically, so that wiremock-gui can show the same folder structure.

You can also update mapping metadata to create a structure manually. This helps if you do not store mappings, but load
them via http, or if you do not want to place the file in different directories.

metadata structure:

```json
{
  "metadata": {
    "wiremock-gui": {
      "folder": "/some/folder"
    }
  }
}
```

will create following structure in the gui:

![alt folder-image](./images/folder.png)

While editing a mapping you can add the metadata structure for a folde via "general functions" -> "add Folder".

### drag-and-drop

drag-and-drop into folders is currently <b>not</b> supported. It is a more complex topic, as it is currently not
possible to sort mappings.

There is a branch on which drag-and-drop is implemented. So if you are interested you can test it there. Due to the
mentioned not supported sorting mappings might jump to a different location after reloading.

# Test mappings

Since 2.32.0.2

Allows testing of mappings via an HTTP request. This feature tries to extract url and content-type from mapping
information. The prefilled data highly depends on how the request in the mapping is defined.

When executing the request the response is shown. A badge indicates if the selected mapping answered the
request. If this is the case the following is shown:

![alt test-match](./images/test-matches.png)

If another mapping answered the request a link to the mapping, which answered the request is shown:

![alt test-no-match](./images/test-no-match.png)

Keep in mind this feature will never be as powerful as tools like Postman, Insomnia, etc. So the overall idea is to
provide a quick way to test if your mapping is properly setup.

## Features except gui

Custom Handlebars helpers

| Name | Parameter | Description                                                                                         |
|------|-----------|-----------------------------------------------------------------------------------------------------|
| JWT  | algo      | Signing algorithm. Check jsonwebtoken for SignatureAlgorithm. E.g. RS256                            |
|      | key       | Base64 encoded key to use. Kind of key depends on used algo                                         |
|      | claims    | a json string which describes the claims to use. Must not be null in case no payload is defined     |
|      | payload   | a json string which contains the content of the jwt. Must not be null in case no claims are defined |
|      | header    | a json string which contains the header to use                                                      |

## Docker

### Breaking Change > 2.35.0.1

The docker images are based on the official [wiremock](https://hub.docker.com/r/wiremock/wiremock) images now.
Therefore, check the official guide regarding configuration etc. The docker compose example below is alread updated.

### Docker Compose

A short example of a compose file

```yaml
version: "3"
services:
  wiremock:
    image: "holomekc/wiremock-gui:latest"
    container_name: my_wiremock
    ports:
      # This is just an example of a port mapping
      - "8088:8089"
      - "8084:8088"
    command:
      "--port 8089 --https-port 8088 --max-request-journal 1000 --local-response-templating"
    volumes:
      - ./root-dir:/home/wiremock
    environment:
      WIREMOCK_MY_VAR: "systemValue response templating feature"
```

### Docker Images

[Docker Hub](https://hub.docker.com/r/holomekc/wiremock-gui)

In the past only alpine images existed. New versioning concept is:

holomekc/wiremock-gui:{version} or holomekc/wiremock-gui:latest

- linux/amd64
- linux/arm/v7
- linux/arm64

holomekc/wiremock-gui:{version}-alpine or holomekc/wiremock-gui:latest-alpine

- linux/amd64

#### Mac M[1-2]

In case you want to use this Docker image on an Apple Mac with M1 or M2 processor you cannot use the alpine image. The
docker images are based on the official wiremock docker images. I only replace the wiremock jar file in the image. The
official wiremock docker images use eclipse-temurin as base image for the alpine and none alpine version. Sadly the
alpine version of temurin does not support arm yet. See: https://github.com/adoptium/containers/issues/158.
Theoretically, I could switch to a different base image, but this would create increased maintenance. I hope temurin is
updated soon-ish. Please use the none alpine version on a Mac for the time being.

#### Images

[Mappings](./images/mappings.png)

[Separated View](./images/mappings-separated.png)

[StateMachine](./images/state-machine.png)

[Test](./images/test.png)

[Test Response](./images/test-response.png)

#### Security
- XSS issue in versions < 3.0.4.0. See: https://github.com/holomekc/wiremock/issues/51 for details.
