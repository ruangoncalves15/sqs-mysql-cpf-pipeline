#!/usr/bin/env node

/**
 * Generate sample CSV file for testing
 * Usage: node examples/sample-csv-generator.js > sample.csv
 */

const fs = require('fs');
const path = require('path');

// Valid CPF for testing (11144477735 is a valid test CPF)
const validCPFs = [
  '11144477735',
  '98765432100',
  '12345678909',
];

// Generate random 9-digit number
function random9Digits() {
  return Math.floor(100000000 + Math.random() * 900000000).toString();
}

// Generate valid CPF check digits
function generateCPF(digits) {
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(digits.charAt(i)) * (10 - i);
  }
  let digit1 = 11 - (sum % 11);
  if (digit1 >= 10) digit1 = 0;
  
  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt((digits + digit1).charAt(i)) * (11 - i);
  }
  let digit2 = 11 - (sum % 11);
  if (digit2 >= 10) digit2 = 0;
  
  return digits + digit1 + digit2;
}

// Generate CSV
function generateCSV(numRows) {
  console.log('cpf,name');
  
  for (let i = 0; i < numRows; i++) {
    let cpf;
    
    // Mix valid and generated CPFs
    if (i < validCPFs.length) {
      cpf = validCPFs[i];
    } else {
      cpf = generateCPF(random9Digits());
    }
    
    const name = `Test User ${i + 1}`;
    console.log(`${cpf},${name}`);
  }
}

const numRows = parseInt(process.argv[2]) || 100;

generateCSV(numRows);

