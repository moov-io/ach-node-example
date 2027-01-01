import { promises as fs } from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import {
    ACHFilesApi,
    BatchHeader,
    Configuration,
    CreateFile,
    EntryDetail,
    FileHeader,
} from 'ach-node-sdk';

const achUrl = process.env.ACH_URL || 'http://localhost:8080';
const outputPath = process.env.OUTPUT_PATH || path.join(__dirname, 'payroll.ach');
const csvPath = path.join(__dirname, 'employees.csv');

const configuration = new Configuration({ basePath: achUrl });
const achFilesApi = new ACHFilesApi(configuration);

// Origin and destination routing numbers from the moov-io/ach PPD examples.
const immediateDestination = '031300012';
const immediateOrigin = '231380104';
const odfiIdentification = immediateOrigin.slice(0, 8);

interface Employee {
    identificationNumber: string;
    individualName: string;
    routingNumber: string;
    accountNumber: string;
    amount: number;
}

function pad2(value: number): string {
    return String(value).padStart(2, '0');
}

function formatYYMMDD(date: Date): string {
    return `${String(date.getFullYear()).slice(-2)}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
}

function formatHHmm(date: Date): string {
    return `${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

// companyDescriptiveDate is a short alphanumeric value. The ACH API does not validate the format.
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function formatDescriptiveDate(date: Date): string {
    return `${MONTHS[date.getMonth()]} ${pad2(date.getDate())}`;
}

function nextBusinessDay(date: Date): Date {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    const weekday = next.getDay();
    if (weekday === 6) {
        next.setDate(next.getDate() + 2);
    } else if (weekday === 0) {
        next.setDate(next.getDate() + 1);
    }
    return next;
}

function parseCsvLine(line: string, prefix: string): string[] {
    const fields: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === ',' && !inQuotes) {
            fields.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    if (inQuotes) {
        throw new Error(`${prefix} has a double quote that is not closed`);
    }
    fields.push(current.trim());
    return fields;
}

function parsePayrollCsv(text: string): Employee[] {
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
    if (lines.length < 2) {
        throw new Error('employees.csv must include a header row and at least one employee');
    }
    const header = parseCsvLine(lines[0], 'employees.csv row 1').map((name) => name.trim());
    const index = (name: string): number => {
        const i = header.indexOf(name);
        if (i < 0) {
            throw new Error(`employees.csv is missing the ${name} column`);
        }
        return i;
    };
    const idIdx = index('identificationNumber');
    const nameIdx = index('individualName');
    const routingIdx = index('routingNumber');
    const accountIdx = index('accountNumber');
    const amountIdx = index('amount');

    return lines.slice(1).map((line, row) => {
        const prefix = `employees.csv row ${row + 2}`;
        const cols = parseCsvLine(line, prefix);
        if (cols.length !== header.length) {
            throw new Error(`${prefix} must have ${header.length} columns, but has ${cols.length}`);
        }
        const amountText = cols[amountIdx];
        const amount = Number(amountText);
        if (!/^[0-9]+$/.test(amountText) || !Number.isSafeInteger(amount) || amount < 1 || amount > 9999999999) {
            throw new Error(`${prefix} must have an amount in cents from 1 to 9999999999, with digits only`);
        }
        const routingNumber = cols[routingIdx];
        if (!/^[0-9]{9}$/.test(routingNumber)) {
            throw new Error(`${prefix} must have a 9-digit routing number`);
        }
        if (!validCheckDigit(routingNumber)) {
            throw new Error(`${prefix} has a routing number with an invalid check digit`);
        }
        const identificationNumber = cols[idIdx];
        const individualName = cols[nameIdx];
        const accountNumber = cols[accountIdx];
        if ([...identificationNumber].length > 15) {
            throw new Error(`${prefix} must have an identificationNumber of 15 characters or fewer`);
        }
        if (individualName.length === 0 || [...individualName].length > 22) {
            throw new Error(`${prefix} must have an individualName of 1 to 22 characters`);
        }
        if (accountNumber.length === 0 || [...accountNumber].length > 17) {
            throw new Error(`${prefix} must have an accountNumber of 1 to 17 characters`);
        }
        return {
            identificationNumber,
            individualName,
            routingNumber,
            accountNumber,
            amount,
        };
    });
}

function validCheckDigit(routingNumber: string): boolean {
    const weights = [3, 7, 1, 3, 7, 1, 3, 7, 1];
    let sum = 0;
    for (let i = 0; i < weights.length; i++) {
        sum += Number(routingNumber[i]) * weights[i];
    }
    return sum % 10 === 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function getErrorMessage(err: unknown): string {
    let message = 'Unknown error';
    if (err instanceof Error) {
        message = err.message;
    } else if (typeof err === 'string' && err.trim()) {
        message = err;
    }
    if (isRecord(err) && isRecord(err.response)) {
        let data = err.response.data;
        if (typeof data === 'string') {
            try {
                data = JSON.parse(data);
            } catch {
                // The API returned a plain text error.
            }
        }
        if (typeof data === 'string' && data.trim()) {
            message = data;
        } else if (isRecord(data)) {
            if (typeof data.error === 'string' && data.error.trim()) {
                message = data.error;
            } else if (typeof data.message === 'string' && data.message.trim()) {
                message = data.message;
            }
        }
    }
    message = message.replace(/\s*[\r\n]+\s*/g, ' ').trim();
    return message || 'Unknown error';
}

async function waitForAch(): Promise<void> {
    const pingUrl = `${achUrl}/ping`;
    let lastError: unknown;
    for (let attempt = 0; attempt < 30; attempt++) {
        try {
            const response = await fetch(pingUrl);
            if (response.ok) {
                return;
            }
            lastError = `GET ${pingUrl} returned ${response.status}`;
        } catch (err) {
            lastError = err;
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`The ACH API at ${achUrl} did not respond to /ping: ${String(lastError)}`);
}

/**
 * POST a file to the ACH API with a JSON body and a Content-Type JSON header.
 * The generated client takes optional validation flags before the request options.
 */
function createFile(fileID: string, body: CreateFile) {
    const options = {
        headers: {
            'Content-Type': 'application/json',
        },
    };
    return achFilesApi.createFile(
        fileID,
        JSON.stringify(body),
        undefined, // xRequestID
        undefined, // skipAll
        undefined, // requireABAOrigin
        undefined, // bypassOrigin
        undefined, // bypassOriginValidation
        undefined, // bypassDestination
        undefined, // bypassDestinationValidation
        undefined, // customTraceNumbers
        undefined, // allowZeroBatches
        undefined, // allowMissingFileHeader
        undefined, // allowMissingFileControl
        undefined, // bypassCompanyIdentificationMatch
        undefined, // customReturnCodes
        undefined, // unequalServiceClassCode
        undefined, // unorderedBatchNumbers
        undefined, // allowUnorderedBatchNumbers
        undefined, // allowInvalidCheckDigit
        undefined, // unequalAddendaCounts
        undefined, // preserveSpaces
        undefined, // allowInvalidAmounts
        options,
    );
}

async function main(): Promise<void> {
    const employees = parsePayrollCsv(await fs.readFile(csvPath, 'utf8'));
    await waitForAch();
    const now = new Date();
    const effective = nextBusinessDay(now);
    const fileID = randomUUID();

    const fileHeader: FileHeader = {
        immediateOrigin,
        immediateOriginName: 'My Bank Name',
        immediateDestination,
        immediateDestinationName: 'Federal Reserve Bank',
        fileCreationDate: formatYYMMDD(now),
        fileCreationTime: formatHHmm(now),
        fileIDModifier: 'A',
    };

    const batchHeader: BatchHeader = {
        id: randomUUID(),
        serviceClassCode: 220,
        companyName: 'MY COMPANY',
        companyIdentification: immediateOrigin,
        standardEntryClassCode: 'PPD',
        companyEntryDescription: 'PAYROLL',
        companyDescriptiveDate: formatDescriptiveDate(now),
        effectiveEntryDate: formatYYMMDD(effective),
        originatorStatusCode: 1,
        ODFIIdentification: odfiIdentification,
        batchNumber: 1,
    };

    const entryDetails: EntryDetail[] = employees.map((employee, index) => {
        const sequence = String(index + 1).padStart(7, '0');
        const entry: EntryDetail = {
            id: randomUUID(),
            transactionCode: 22,
            RDFIIdentification: employee.routingNumber.slice(0, 8),
            checkDigit: employee.routingNumber.slice(8),
            DFIAccountNumber: employee.accountNumber,
            amount: employee.amount,
            identificationNumber: employee.identificationNumber,
            individualName: employee.individualName,
            discretionaryData: '',
            addendaRecordIndicator: 0,
            traceNumber: `${odfiIdentification}${sequence}`,
        };
        return entry;
    });

    const body: CreateFile = {
        id: fileID,
        fileHeader,
        batches: [
            {
                batchHeader,
                entryDetails,
            },
        ],
        IATBatches: [],
    };

    const created = await createFile(fileID, body);
    const id = created.data.id || fileID;
    const contentsUrl = `${achUrl}/files/${encodeURIComponent(id)}/contents`;
    console.log(`File ID: ${id}`);
    console.log(`Contents URL: ${contentsUrl}`);

    const contents = await achFilesApi.getFileContents(id);
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, contents.data);
    console.log(`Wrote NACHA file to ${outputPath}`);
}

if (require.main === module) {
    main().catch((err: unknown) => {
        console.error(getErrorMessage(err));
        process.exitCode = 1;
    });
}

export { parsePayrollCsv, getErrorMessage };
