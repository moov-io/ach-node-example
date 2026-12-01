# moov-io/ach-node-example

This repository is a sample Node.js app. It is not the official SDK.

The sample reads a CSV file of payroll data and uses the [moov-io/ach](https://github.com/moov-io/ach) HTTP API to build a NACHA-compliant PPD ACH file. To use the ACH API from Node.js in your own project, start with the [ach-node-sdk](https://github.com/moov-io/ach-node-sdk) package.

If you need a full stack service that sends ACH files to your bank, see [achgateway](https://github.com/moov-io/achgateway).

## Prerequisites

Install these tools before you run the sample:

- [Node.js](https://nodejs.org/) 18 or later, and npm
- [Docker](https://docs.docker.com/get-docker/) (when you run the ACH API in a container)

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

   Compose builds the sample image, starts the ACH API, waits until `GET /ping` succeeds, and then runs the sample.

   Or run the ACH API in one terminal and the sample on your machine. In the first terminal:

   ```
   docker run --rm -p 8080:8080 moov/ach:v1.69.1
   ```

   In a second terminal:

   ```
   npm ci
   npm start
   ```

   The sample calls `http://localhost:8080` by default. To use a different ACH API, set the `ACH_URL` environment variable. In Compose, the sample uses `http://ach:8080`.

3. Read the output. A successful run prints the file ID and the contents URL, for example:

   ```
   File ID: 550e8400-e29b-41d4-a716-446655440000
   Contents URL: http://localhost:8080/files/550e8400-e29b-41d4-a716-446655440000/contents
   Wrote NACHA file to payroll.ach
   ```

   The sample writes the NACHA file to `payroll.ach` in the project directory. You can also fetch the same file from `/files/{id}/contents`, or list files at `http://localhost:8080/files`.

## What the sample does

1. Read employee rows from `employees.csv`. Amounts are in cents.
2. Build one PPD credit batch with a `PAYROLL` description and computed dates.
3. POST the file to the ACH API.
4. GET the file contents and save them as `payroll.ach`.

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
