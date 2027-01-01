import { test } from 'node:test';
import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { getErrorMessage, parsePayrollCsv } from './payroll';

const header = 'identificationNumber,individualName,routingNumber,accountNumber,amount';

test('reads the sample CSV', () => {
    const employees = parsePayrollCsv(fs.readFileSync(path.join(__dirname, 'employees.csv'), 'utf8'));
    assert.deepStrictEqual(employees[0], {
        identificationNumber: 'EMP001',
        individualName: 'Alice Rivera',
        routingNumber: '031300012',
        accountNumber: '123456789',
        amount: 150000,
    });
    assert.strictEqual(employees.length, 3);
});

test('reads quoted and reordered columns', () => {
    const employees = parsePayrollCsv('amount,routingNumber,accountNumber,individualName,identificationNumber\r\n9999999999,031300012,00123,"Rivera, ""Alice""",\r\n');
    assert.deepStrictEqual(employees, [{
        identificationNumber: '',
        individualName: 'Rivera, "Alice"',
        routingNumber: '031300012',
        accountNumber: '00123',
        amount: 9999999999,
    }]);
});

test('rejects invalid amounts', () => {
    for (const amount of ['', '   ', '0', '-1', '1.5', '1e3', '0x10', '+1', 'abc', '10000000000', '99999999999999999999']) {
        assert.throws(() => parsePayrollCsv(header + '\nEMP001,Alice Rivera,031300012,123456789,' + amount), /amount/, amount);
    }
});

test('rejects invalid routing numbers', () => {
    for (const routing of ['', 'abc031300012', '031300012a', '0313-00012', '03130001', '0313000120', '031300013', '０３１３０００１２']) {
        assert.throws(() => parsePayrollCsv(header + '\nEMP001,Alice Rivera,' + routing + ',123456789,100'), /routing number/, routing);
    }
});

test('rejects missing, extra, or invalid fields', () => {
    const rows = [
        'EMP001,Alice Rivera,031300012,123456789',
        'EMP001,Alice Rivera,031300012,123456789,100,extra',
        'EMP001,,031300012,123456789,100',
        'EMP001,Alice Rivera,031300012,,100',
        '1234567890123456,Alice Rivera,031300012,123456789,100',
        'EMP001,12345678901234567890123,031300012,123456789,100',
        'EMP001,Alice Rivera,031300012,123456789012345678,100',
    ];
    for (const row of rows) {
        assert.throws(() => parsePayrollCsv(header + '\n' + row), /employees.csv row 2/, row);
    }
    assert.throws(() => parsePayrollCsv(header + '\nEMP001,Alice Rivera,031300012,123456789,"100'), /row 2 has a double quote that is not closed/);
});

test('returns only the error message', () => {
    const cases: [unknown, string][] = [
        [Object.assign(new Error('Request failed with status code 400'), {
            response: { data: { error: 'Invalid amount', File: { accountNumber: '123456789' } } },
        }), 'Invalid amount'],
        [{ response: { data: { message: 'Invalid request' } } }, 'Invalid request'],
        [{ response: { data: '{"error":"Invalid file"}' } }, 'Invalid file'],
        [{ response: { data: 'Service unavailable\n' } }, 'Service unavailable'],
        [Object.assign(new Error('Request failed with status code 500'), {
            response: { data: { File: { accountNumber: '123456789' } } },
        }), 'Request failed with status code 500'],
        [new Error('EACCES: permission denied'), 'EACCES: permission denied'],
        [undefined, 'Unknown error'],
    ];
    for (const [err, expected] of cases) {
        assert.strictEqual(getErrorMessage(err), expected);
    }
});
