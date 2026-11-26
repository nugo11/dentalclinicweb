/**
 * Pure financial calculation helpers for order completion, insurance co-pay,
 * patient debt, and insurance transfer reconciliation.
 */

const roundMoney = (val) => Math.round((Number(val) || 0) * 100) / 100;

/**
 * Calculates order billing breakdown upon order completion.
 *
 * When payerType === "insurance":
 *  - `insuranceAmount` is the insurer's coverage (NOT patient debt).
 *  - `patientPayable` = totalAmount - insuranceAmount (patient's co-pay).
 *  - `debtAmount` = max(0, patientPayable - patientPaidAmount).
 *  - `paidAmount` starts as `patientPaidAmount` (actual money received at closing);
 *    insurance coverage sits in pending insurance receivables until confirmed.
 */
export const calculateOrderBilling = ({
  totalAmount = 0,
  payerType = "personal",
  insuranceAmount = 0,
  patientPaidAmount = 0,
}) => {
  const total = Math.max(0, roundMoney(totalAmount));
  const rawInsurance = payerType === "insurance" ? Math.max(0, roundMoney(insuranceAmount)) : 0;
  const coveredByInsurance = Math.min(total, rawInsurance);
  const patientPayable = Math.max(0, roundMoney(total - coveredByInsurance));
  const patientPaid = Math.max(0, roundMoney(patientPaidAmount));
  const debtAmount = Math.max(0, roundMoney(patientPayable - patientPaid));
  const insuranceStatus = coveredByInsurance > 0 ? "pending" : null;
  const paidAmount = patientPaid;

  let paymentStatus = "unpaid";
  if (debtAmount === 0 && coveredByInsurance === 0) {
    paymentStatus = "paid";
  } else if (debtAmount === 0 && coveredByInsurance > 0) {
    paymentStatus = "insurance_pending";
  } else if (paidAmount > 0) {
    paymentStatus = "partial";
  }

  return {
    price: total,
    insuranceAmount: coveredByInsurance,
    insuranceReceivedAmount: 0,
    insuranceStatus,
    patientPayable,
    patientPaidAmount: patientPaid,
    paidAmount,
    debtAmount,
    paymentStatus,
  };
};

/**
 * Computes remaining pending insurance receivable for a finalized order.
 */
export const getPendingInsuranceAmount = (order) => {
  if (!order) return 0;
  const totalIns = Math.max(0, roundMoney(order.insuranceAmount));
  if (totalIns <= 0) return 0;
  const receivedIns = Math.max(0, roundMoney(order.insuranceReceivedAmount));
  return Math.max(0, roundMoney(totalIns - receivedIns));
};

/**
 * Applies an incoming bank transfer / settlement from an insurance company.
 */
export const applyInsurancePayment = (order, transferAmount) => {
  const pending = getPendingInsuranceAmount(order);
  const amount = Math.min(pending, Math.max(0, roundMoney(transferAmount)));
  const newInsuranceReceived = roundMoney((Number(order.insuranceReceivedAmount) || 0) + amount);
  const newPending = Math.max(0, roundMoney((Number(order.insuranceAmount) || 0) - newInsuranceReceived));
  const newPaidAmount = roundMoney((Number(order.paidAmount) || 0) + amount);
  const currentDebt = Math.max(0, roundMoney(order.debtAmount));

  const insuranceStatus = newPending === 0 ? "received" : newInsuranceReceived > 0 ? "partial" : "pending";

  let paymentStatus = "partial";
  if (currentDebt === 0 && newPending === 0) {
    paymentStatus = "paid";
  } else if (currentDebt === 0 && newPending > 0) {
    paymentStatus = "insurance_pending";
  }

  return {
    insuranceReceivedAmount: newInsuranceReceived,
    pendingInsurance: newPending,
    insuranceStatus,
    paidAmount: newPaidAmount,
    paymentStatus,
  };
};

/**
 * Applies a patient debt repayment without affecting insurance balances.
 */
export const applyDebtRepayment = (order, repayAmount) => {
  const currentDebt = Math.max(0, roundMoney(order.debtAmount));
  const amount = Math.min(currentDebt, Math.max(0, roundMoney(repayAmount)));
  const newDebtAmount = Math.max(0, roundMoney(currentDebt - amount));
  const newPaidAmount = roundMoney((Number(order.paidAmount) || 0) + amount);
  const prevPatientPaid =
    order.patientPaidAmount !== undefined
      ? Number(order.patientPaidAmount)
      : Number(order.paidAmount || 0);
  const newPatientPaidAmount = roundMoney(prevPatientPaid + amount);
  const pendingInsurance = getPendingInsuranceAmount(order);

  let paymentStatus = "partial";
  if (newDebtAmount === 0 && pendingInsurance === 0) {
    paymentStatus = "paid";
  } else if (newDebtAmount === 0 && pendingInsurance > 0) {
    paymentStatus = "insurance_pending";
  }

  return {
    paidAmount: newPaidAmount,
    patientPaidAmount: newPatientPaidAmount,
    debtAmount: newDebtAmount,
    paymentStatus,
  };
};
