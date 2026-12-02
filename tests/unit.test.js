import test from "node:test";
import assert from "node:assert/strict";
import writeXlsxFile from "write-excel-file/node";
import {
  normalizeRole,
  isDoctorRole,
  getRoleLabel,
  FINANCE_ROLES,
} from "../src/utils/roleUtils.js";
import { escapeHtml, escapeXml, sanitizeUrl } from "../src/utils/sanitize.js";
import { getLocalDateString, getLocalMonthString } from "../src/utils/dateUtils.js";
import {
  cleanPhone,
  formatPhone,
  validatePhone,
  cleanForeignPhone,
  validateForeignPhone,
  sanitizeForeignPhoneInput,
  formatDisplayPhone,
} from "../src/utils/phoneFormatter.js";
import {
  normalizePlanId,
  getPlan,
  canAddPatient,
  canAddService,
  canAddDoctor,
} from "../src/config/plans.js";
import {
  PATIENT_SHEET_NAME,
  PATIENT_EXCEL_COLUMNS,
  parseAndValidatePatientExcel,
} from "../src/utils/patientExcelUtils.js";
import { createOtpChallenge, verifyOtpChallenge } from "../api/sms-otp.js";
import {
  calculateOrderBilling,
  getPendingInsuranceAmount,
  applyInsurancePayment,
  applyDebtRepayment,
} from "../src/utils/billingUtils.js";

test("roleUtils normalizes variants and protects finance roles", () => {
  assert.equal(normalizeRole("ექიმი"), "doctor");
  assert.equal(normalizeRole("Doctor "), "doctor");
  assert.equal(normalizeRole("ადმინისტრატორი"), "admin");
  assert.equal(normalizeRole("მენეჯერი"), "manager");
  assert.equal(normalizeRole("რეგისტრატორი"), "receptionist");
  assert.equal(normalizeRole("ბუღალტერი"), "accountant");
  assert.equal(isDoctorRole("ექიმი"), true);
  assert.equal(isDoctorRole("admin"), false);
  assert.equal(getRoleLabel("Doctor"), "ექიმი");
  assert.deepEqual(FINANCE_ROLES, ["admin", "manager", "accountant"]);
});

test("sanitize helpers escape HTML/XML and reject unsafe URLs", () => {
  assert.equal(escapeHtml('<script>alert("x")</script> & \'y\''), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;");
  assert.equal(escapeXml("<Tag a=\"1\" b='2'>A & B</Tag>"), "&lt;Tag a=&quot;1&quot; b=&apos;2&apos;&gt;A &amp; B&lt;/Tag&gt;");
  assert.equal(sanitizeUrl("https://cdn.example.com/img.png"), "https://cdn.example.com/img.png");
  assert.equal(sanitizeUrl("/logo.png"), "/logo.png");
  assert.equal(sanitizeUrl("javascript:alert(1)"), "");
  assert.equal(sanitizeUrl("data:text/html,<script>"), "");
  assert.equal(sanitizeUrl("//evil.com/x"), "");
});

test("dateUtils formats local date and month consistently", () => {
  const sample = new Date(2026, 4, 9, 23, 55, 0); // May 9 local
  assert.equal(getLocalDateString(sample), "2026-05-09");
  assert.equal(getLocalMonthString(sample), "2026-05");
});

test("phoneFormatter cleans, formats and validates Georgian and foreign numbers", () => {
  assert.equal(cleanPhone("+995 595-12-34-56"), "595123456");
  assert.equal(formatPhone("595123456"), "595 12 34 56");
  assert.equal(formatPhone("0322123456"), "032 2 12 34 56");
  assert.equal(validatePhone("595 12 34 56", true), null);
  assert.ok(validatePhone("12345", true));

  // Foreign / international phone helpers
  assert.equal(sanitizeForeignPhoneInput("+44 (7700) 900-077abc"), "+44 (7700) 900-077");
  assert.equal(cleanForeignPhone("  +44   7700  900077 "), "+44 7700 900077");
  assert.equal(validateForeignPhone("+44 7700 900077", true), null);
  assert.equal(validateForeignPhone("+55 11 98765 4321", true), null);
  assert.equal(validateForeignPhone("07700900077", true), null);
  assert.ok(validateForeignPhone("", true));
  assert.equal(validateForeignPhone("", false), null);
  assert.ok(validateForeignPhone("1234", true));
  assert.ok(validateForeignPhone("+44 abc 12345", true));

  // Display helper preserves foreign numbers without truncating
  assert.equal(formatDisplayPhone("595123456", false), "595 12 34 56");
  assert.equal(formatDisplayPhone("+55 11 98765 4321", true), "+55 11 98765 4321");
  assert.equal(formatDisplayPhone("+55 11 98765 4321", false), "+55 11 98765 4321");
});

test("plans enforces limits and normalizes legacy plan names", () => {
  assert.equal(normalizePlanId("solo"), "business");
  assert.equal(normalizePlanId("pro"), "custom");
  assert.equal(getPlan("free").maxPatients, 50);
  assert.equal(canAddPatient("free", 49), true);
  assert.equal(canAddPatient("free", 50), false);
  assert.equal(canAddService("free", 9), true);
  assert.equal(canAddService("free", 10), false);
  assert.equal(canAddDoctor("free", 3), false);
  assert.equal(canAddDoctor("business", 6), false);
  assert.equal(canAddDoctor("custom", 14, 15), true);
  assert.equal(canAddDoctor("custom", 15, 15), false);
});

test("patientExcelUtils validates rows, skips sample row, and enforces all-or-nothing", async () => {
  const makeXlsxFile = async (name, rows) => {
    const data = rows.map((row) =>
      row.map((val) => ({ value: val ?? "", type: String }))
    );
    const buf = await writeXlsxFile(data, { sheet: PATIENT_SHEET_NAME }).toBuffer();
    return new File([buf], name, {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  };

  const badExt = await parseAndValidatePatientExcel(new File(["hi"], "bad.csv"));
  assert.ok(badExt.fileError);

  const headers = PATIENT_EXCEL_COLUMNS.map((c) => c.header);
  const validFile = await makeXlsxFile("patients.xlsx", [
    headers,
    ["მაგ: გიორგი მაისურაძე", "595 12 34 56", "თბილისი", "ჭავჭავაძე 1", "01001012345", "არა", "1990-05-15", "g@a.ge", "მამრობითი", "O+", "", "", ""],
    ["ნინო კაპანაძე", "599123456", "ბათუმი", "რუსთაველის 5", "01024056789", "", "15.05.1992", "Nino@Test.GE", "მდედრობითი", "A+", "პენიცილინი", "ასთმა", "შენიშვნა"],
    ["John Smith", "+44 7700 900077", "თბილისი", "პეკინის 10", "AB1234567", "", "1988-03-20", "john@test.com", "male", "O+", "", "", ""],
    ["Maria Lopez", "597112233", "თბილისი", "ვაჟას 2", "123456789", "", "", "", "female", "", "", "", ""],
    ["Hans Mueller", "+49 170 1234567", "თბილისი", "აბაშიძის 8", "", "", "", "", "male", "", "", "", ""],
    ["Lucas Silva", "07700 900077", "ბათუმი", "გორგილაძის 12", "", "დიახ", "", "", "male", "", "", "", ""],
    ["Carlos Lima", "+55 11 98765 4321", "თბილისი", "მელიქიშვილის 4", "BR998877", "დიახ", "", "", "male", "", "", "", ""],
  ]);

  const validRes = await parseAndValidatePatientExcel(validFile, new Set(["11111111111"]));
  assert.equal(validRes.fileError, null);
  assert.equal(validRes.errors.length, 0);
  assert.equal(validRes.skippedSampleRow, true);
  assert.equal(validRes.validPatients.length, 6);
  assert.equal(validRes.validPatients[0].phone, "599 12 34 56");
  assert.equal(validRes.validPatients[0].birthDate, "1992-05-15");
  assert.equal(validRes.validPatients[0].isForeignCitizen, false);
  assert.equal(validRes.validPatients[1].personalId, "AB1234567");
  assert.equal(validRes.validPatients[1].phone, "+44 7700 900077");
  assert.equal(validRes.validPatients[1].isForeignCitizen, true);
  assert.equal(validRes.validPatients[2].personalId, "123456789");
  assert.equal(validRes.validPatients[2].phone, "597 11 22 33");
  assert.equal(validRes.validPatients[2].isForeignCitizen, true);
  assert.equal(validRes.validPatients[3].phone, "+49 170 1234567");
  assert.equal(validRes.validPatients[3].isForeignCitizen, true);
  assert.equal(validRes.validPatients[4].phone, "07700 900077");
  assert.equal(validRes.validPatients[4].isForeignCitizen, true);
  assert.equal(validRes.validPatients[5].phone, "+55 11 98765 4321");
  assert.equal(validRes.validPatients[5].isForeignCitizen, true);

  // Backward compatibility: older Excel files without explicit isForeignCitizen column
  const legacyHeaders = [
    "სახელი და გვარი *",
    "ტელეფონი *",
    "რეგიონი / ქალაქი *",
    "ფაქტობრივი მისამართი *",
    "პირადი / პასპორტის ნომერი",
  ];
  const legacyFile = await makeXlsxFile("legacy.xlsx", [
    legacyHeaders,
    ["Elena Petrova", "+380 50 123 4567", "თბილისი", "რუსთაველის 1", "UA123456"],
  ]);
  const legacyRes = await parseAndValidatePatientExcel(legacyFile);
  assert.equal(legacyRes.fileError, null);
  assert.equal(legacyRes.errors.length, 0);
  assert.equal(legacyRes.validPatients.length, 1);
  assert.equal(legacyRes.validPatients[0].phone, "+380 50 123 4567");
  assert.equal(legacyRes.validPatients[0].isForeignCitizen, true);

  const invalidFile = await makeXlsxFile("invalid.xlsx", [
    headers,
    ["ა", "123", "", "", "11111111111", "არა", "2099-01-01", "bad-email", "x", "Z+", "", "", ""],
    ["გიორგი ტესტი", "+44 7700 900077", "თბილისი", "პეკინის 1", "AB123", "არა", "", "", "", "", "", "", ""],
  ]);
  const invalidRes = await parseAndValidatePatientExcel(invalidFile, new Set(["11111111111"]));
  assert.ok(invalidRes.errors.length >= 8);
  assert.ok(invalidRes.errors.some((e) => e.message.includes("ბაზაში")));
  assert.ok(invalidRes.errors.some((e) => e.rowNumber === 3 && e.field === "ტელეფონი"));
  assert.ok(invalidRes.errors.some((e) => e.rowNumber === 3 && e.field === "პირადი / პასპორტის ნომერი"));
});

test("sms-otp HMAC challenge creates and verifies safely", () => {
  const secret = "test-otp-secret-key-12345";
  const { challengeToken } = createOtpChallenge({
    phone: "595 12 34 56",
    code: "654321",
    purpose: "register",
    secret,
    ttlMs: 60_000,
  });

  assert.equal(
    verifyOtpChallenge({
      phone: "595123456",
      code: "654321",
      purpose: "register",
      challengeToken,
      secret,
    }),
    true
  );

  assert.equal(
    verifyOtpChallenge({
      phone: "595123456",
      code: "000000",
      purpose: "register",
      challengeToken,
      secret,
    }),
    false
  );

  assert.equal(
    verifyOtpChallenge({
      phone: "595000000",
      code: "654321",
      purpose: "register",
      challengeToken,
      secret,
    }),
    false
  );

  assert.equal(
    verifyOtpChallenge({
      phone: "595123456",
      code: "654321",
      purpose: "recovery",
      challengeToken,
      secret,
    }),
    false
  );

  assert.equal(
    verifyOtpChallenge({
      phone: "595123456",
      code: "654321",
      purpose: "register",
      challengeToken: challengeToken.slice(0, -2) + "xx",
      secret,
    }),
    false
  );

  const expired = createOtpChallenge({
    phone: "595123456",
    code: "123456",
    purpose: "register",
    secret,
    ttlMs: -10,
  });
  assert.equal(
    verifyOtpChallenge({
      phone: "595123456",
      code: "123456",
      purpose: "register",
      challengeToken: expired.challengeToken,
      secret,
    }),
    false
  );
});

test("billingUtils separates insurance coverage from patient debt and reconciles transfers", () => {
  // 150 GEL total, 70 GEL insurance, 80 GEL paid by patient => 0 patient debt, 70 pending insurance
  const insOrder = calculateOrderBilling({
    totalAmount: 150,
    payerType: "insurance",
    insuranceAmount: 70,
    patientPaidAmount: 80,
  });
  assert.equal(insOrder.price, 150);
  assert.equal(insOrder.insuranceAmount, 70);
  assert.equal(insOrder.patientPayable, 80);
  assert.equal(insOrder.patientPaidAmount, 80);
  assert.equal(insOrder.paidAmount, 80);
  assert.equal(insOrder.debtAmount, 0);
  assert.equal(insOrder.insuranceStatus, "pending");
  assert.equal(insOrder.paymentStatus, "insurance_pending");
  assert.equal(getPendingInsuranceAmount(insOrder), 70);

  // Confirm insurance bank transfer of 70 GEL => paidAmount becomes 150, status 'paid'
  const settled = applyInsurancePayment(insOrder, 70);
  assert.equal(settled.insuranceReceivedAmount, 70);
  assert.equal(settled.pendingInsurance, 0);
  assert.equal(settled.insuranceStatus, "received");
  assert.equal(settled.paidAmount, 150);
  assert.equal(settled.paymentStatus, "paid");

  // 150 GEL total, 70 GEL insurance, patient only paid 50 GEL => 30 GEL patient debt (NOT 100!)
  const partialCopay = calculateOrderBilling({
    totalAmount: 150,
    payerType: "insurance",
    insuranceAmount: 70,
    patientPaidAmount: 50,
  });
  assert.equal(partialCopay.debtAmount, 30);
  assert.equal(partialCopay.paymentStatus, "partial");

  // Patient repays remaining 30 GEL co-pay => debt 0, insurance still pending 70 GEL
  const afterDebtRepay = applyDebtRepayment(partialCopay, 30);
  assert.equal(afterDebtRepay.debtAmount, 0);
  assert.equal(afterDebtRepay.patientPaidAmount, 80);
  assert.equal(afterDebtRepay.paidAmount, 80);
  assert.equal(afterDebtRepay.paymentStatus, "insurance_pending");

  // 100% insurance covered (150 GEL) => 0 patient payable, 0 debt, 150 pending insurance
  const fullIns = calculateOrderBilling({
    totalAmount: 150,
    payerType: "insurance",
    insuranceAmount: 150,
    patientPaidAmount: 0,
  });
  assert.equal(fullIns.patientPayable, 0);
  assert.equal(fullIns.debtAmount, 0);
  assert.equal(fullIns.paidAmount, 0);
  assert.equal(fullIns.insuranceStatus, "pending");

  // Personal payer ignores insuranceAmount and tracks unpaid balance as debt
  const personalOrder = calculateOrderBilling({
    totalAmount: 150,
    payerType: "personal",
    insuranceAmount: 70,
    patientPaidAmount: 100,
  });
  assert.equal(personalOrder.insuranceAmount, 0);
  assert.equal(personalOrder.debtAmount, 50);
  assert.equal(personalOrder.insuranceStatus, null);
});
