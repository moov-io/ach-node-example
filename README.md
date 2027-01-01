# moov-io/ach-node-example

This repository is a sample Node.js app. It is not the official SDK.

The sample reads a CSV file of payroll data and uses the [moov-io/ach](https://github.com/moov-io/ach) HTTP API to build a NACHA-compliant PPD ACH file. To use the ACH API from Node.js in your own project, start with the [ach-node-sdk](https://github.com/moov-io/ach-node-sdk) package.

If you need a full stack service that sends ACH files to your bank, see [achgateway](https://github.com/moov-io/achgateway).

## Prerequisites

Install the tools for the way you run the sample:

- **Docker Compose:** Install [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/). Use the `docker compose` command. You do not need Node.js or npm on your machine.
- **Local Node.js with the ACH API in Docker:** Install [Node.js](https://nodejs.org/) 18 or later, npm, and [Docker](https://docs.docker.com/get-docker/).
- **Local Node.js with an existing ACH API:** Install [Node.js](https://nodejs.org/) 18 or later, and npm. Set `ACH_URL` if the ACH API is not at `http://localhost:8080`.

## Run the sample

1. Clone this repository and go to the project directory:

   ```
   git clone https://github.com/moov-io/ach-node-example.git
   cd ach-node-example
   ```

2. Start the ACH API and the sample with Docker Compose:

   ```
   docker compose up --build
   ```

   Compose builds the sample image, starts the ACH API, waits until `GET /ping` succeeds, and then runs the sample. The sample runs as the user and group that own the project directory, so that user owns `payroll.ach`. If an earlier version left a `payroll.ach` file that root owns, remove that file before you run the sample.

   Or run the ACH API in one terminal and the sample on your machine. In the first terminal:

   ```
   docker run --rm -p 8080:8080 moov/ach:v1.72.4
   ```

   In a second terminal:

   ```
   npm ci
   npm start
   ```

   If the ACH API is already running, do not start a container. Run `npm ci` and `npm start`.

   The sample calls `http://localhost:8080` by default. To use a different ACH API, set the `ACH_URL` environment variable. In Compose, the sample uses `http://ach:8080`.

3. Read the output. A successful run prints the file ID and the contents URL, for example:

   ```
   File ID: 550e8400-e29b-41d4-a716-446655440000
   Contents URL: http://localhost:8080/files/550e8400-e29b-41d4-a716-446655440000/contents
   Wrote NACHA file to payroll.ach
   ```

   The sample writes the NACHA file to `payroll.ach` in the project directory. Set `OUTPUT_PATH` to write to a different path. You can also fetch the same file from `/files/{id}/contents`, or list files at `http://localhost:8080/files`.

## CSV input

The sample reads `employees.csv` from the project directory. The first row must contain the names of all five columns. The columns can be in any order. Each following row is one employee and must have the same number of fields as the header.

| Column | Value |
| --- | --- |
| `identificationNumber` | Employee identifier, up to 15 characters. This value can be empty. |
| `individualName` | Employee name, 1 to 22 characters. |
| `routingNumber` | Nine digits, including leading zeros, with a valid routing number check digit. Do not use letters, spaces inside the number, or hyphens. |
| `accountNumber` | Account number, 1 to 17 characters. Keep leading zeros. |
| `amount` | Payment amount in cents, from 1 to 9999999999, with digits only. For example, `150000` is 1,500.00. |

Put a field in double quotes if it contains a comma, for example `"Rivera, Alice"`. Use two double quotes for a double quote inside a quoted field. The sample removes spaces at the start and end of fields and ignores empty lines. If the input is invalid, the sample prints an error and does not create an ACH file.

## Run tests

```
npm ci
npm test
```

## Stop Docker Compose

To stop Docker Compose, run this command in the project directory:

```
docker compose down
```

This command removes the containers and the network. This command does not delete `payroll.ach`.

If you start the ACH API with `docker run --rm`, press Ctrl+C in that terminal. Docker then stops the container and removes it.

## Run the sample in CI

To run the sample in continuous integration (CI), use this script. Compose exits when the `example` container exits:

```
status=0
docker compose up --build --abort-on-container-exit --exit-code-from example || status=$?
docker compose down || true
exit $status
```

The `--abort-on-container-exit` flag stops all containers when one container stops. The `--exit-code-from` flag makes Compose return the exit code of the `example` service.

The script runs `docker compose down` after `docker compose up`. The script also runs `docker compose down` when `docker compose up` fails. The script returns the exit code from `docker compose up`. If `docker compose down` fails, the script continues.

## What the sample does

1. Read employee rows from `employees.csv`. Amounts are in cents.
2. Build one PPD credit batch with a `PAYROLL` description and computed dates.
3. POST the file to the ACH API.
4. GET the file contents and save them as `payroll.ach`.

## Effective entry date

The sample sets the effective entry date to the next day that is not a Saturday or a Sunday. The sample does not skip bank holidays. January 1 is a bank holiday. If you run the sample on December 31 and January 1 is a weekday, the effective entry date is January 1. Check the effective entry date in `payroll.ach` before you use the file.

The sample uses the time zone of the process that runs it. When you do not set `TZ`, the sample uses the local time zone of your machine. When you do not set `TZ`, the Compose `example` container uses UTC. The UTC date can be different from your local date. To use another time zone in Compose, set `TZ` for the `example` service in `docker-compose.yml`. For example, set `TZ: America/Chicago`.

## Build and publish the sample image

Run these commands in the project directory. The `makefile` has two targets:

- `make docker`: Pull the base image, build the sample image, and add two tags. The tags are `moov/ach-node-example:<version>` and `moov/ach-node-example:latest`. The version is `vYYYY.MM.DD.1`. The date in the version is the current UTC date. The version always ends with `.1`.
- `make release`: Push both tags to Docker Hub. Run `make docker` before `make release`. Log in to Docker Hub before you run `make release`. Your account must have permission to push `moov/ach-node-example`.

You do not need these targets to run the sample.

## Anatomy of an ACH file

Each line of an ACH file is a record. You need one File Header and one File Control. A file can contain more than one batch. This sample builds a single batch.

- File Header Record
    - Batch Header Record
        - PPD Entry Detail Records
    - Batch Control Record
- File Control Record

Header records and control records mark the start and end of each section, in a way that is similar to HTML tags. Most of the payment data is in the PPD Entry Detail records. A batch can contain more than one entry.

If you want a detailed breakdown of an ACH file, check out the [ACH file structure doc](https://github.com/moov-io/ach/blob/master/docs/file-structure.md). This sample uses typical values for many of the fields.

This tutorial is for people who already understand ACH files and want to build one with the Moov ACH API. It does not cover how you send a completed file to your bank.
