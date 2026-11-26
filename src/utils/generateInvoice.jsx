import { escapeHtml, sanitizeUrl } from "./sanitize";

export const generateInvoice = async (order, clinicData = {}, targetWindow = null) => {
  const vatAmount = order.vatAmount !== undefined 
    ? Number(order.vatAmount) 
    : (order.applyVat ? (Number(order.price || 0) * 0.18) : 0);
  const materialsAmount = order.extraMaterials?.reduce((sum, m) => sum + (Number(m.amount) * Number(m.pricePerUnit || 0)), 0) || 0;
  const servicesAmount = order.billedServices?.reduce((sum, s) => sum + Number(s.price || 0), 0) || Math.max(0, Number(order.price || 0) - materialsAmount - vatAmount);
  const insuranceAmount = Number(order.insuranceAmount || 0);
  const patientPayable = order.patientPayable !== undefined
    ? Number(order.patientPayable)
    : Math.max(0, Number(order.price || 0) - insuranceAmount);
  const safeInsuranceCompany = escapeHtml(order.insuranceInfo?.company || order.insuranceInfo?.provider || "");
  const safePolicyNum = escapeHtml(order.insuranceInfo?.policyNum || "");
  const safeApprovalCode = escapeHtml(order.insuranceInfo?.approvalCode || "");

  const clinicDisplayName = clinicData?.clinicName || clinicData?.name || "AiDent";
  const safeClinicName = escapeHtml(clinicDisplayName);
  const safeLegalName = escapeHtml(clinicData?.legalName || clinicDisplayName);
  const safeIdCode = escapeHtml(clinicData?.idCode || "---");
  const safeAddress = escapeHtml(clinicData?.address || "---");
  const safePhone = escapeHtml(clinicData?.phone || "---");
  const safeLogoUrl = sanitizeUrl(clinicData?.logoUrl);
  const safeStampUrl = sanitizeUrl(clinicData?.stampUrl);
  const safePatientName = escapeHtml(order.patientName || "");
  const safePersonalId = escapeHtml(order.personalId || "");
  const safeOrderId = escapeHtml(order.id?.slice(-8).toUpperCase() || "");

  const content = `
    <html>
      <head>
        <title>ინვოისი - ${safePatientName}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700;900&display=swap');
          body { font-family: 'Inter', sans-serif; padding: 40px; color: #1e293b; line-height: 1.5; background: #fff; }
          .card { max-width: 850px; margin: 0 auto; border: 1px solid #e2e8f0; padding: 50px; border-radius: 32px; position: relative; }
          .header { border-bottom: 2px solid #f1f5f9; padding-bottom: 35px; margin-bottom: 45px; display: flex; justify-content: space-between; align-items: center; }
          .logo-img { height: 70px; object-fit: contain; }
          .clinic-branding h2 { margin: 0; color: #6366f1; font-weight: 900; font-size: 28px; letter-spacing: -1px; }
          .clinic-legal { font-size: 11px; color: #64748b; margin-top: 8px; font-weight: 600; line-height: 1.6; }
          .invoice-info { text-align: right; }
          .title-label { font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.25em; color: #94a3b8; margin-bottom: 10px; }
          .invoice-id { font-size: 16px; font-weight: 700; color: #1e293b; }
          .date-val { font-size: 13px; font-weight: 700; color: #64748b; margin-top: 5px; }
          
          .customer-section { margin-bottom: 50px; display: grid; grid-template-columns: 1fr 1fr; gap: 40px; }
          .label { font-size: 10px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.1em; color: #94a3b8; margin-bottom: 8px; }
          .value { font-size: 16px; font-weight: 700; color: #0f172a; }

          table { width: 100%; border-collapse: collapse; margin-top: 40px; }
          th { text-align: left; font-size: 11px; font-weight: 900; text-transform: uppercase; color: #94a3b8; padding: 20px 15px; border-bottom: 2px solid #f1f5f9; letter-spacing: 0.05em; }
          td { padding: 20px 15px; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #475569; font-weight: 500; }
          .item-category { font-size: 9px; font-weight: 900; color: #6366f1; text-transform: uppercase; display: block; margin-bottom: 4px; }

          .summary-section { margin-top: 50px; display: grid; grid-template-columns: 1.5fr 1fr; gap: 60px; }
          .bank-info { font-size: 11px; color: #64748b; line-height: 1.6; }
          .bank-item { margin-bottom: 15px; padding: 12px; background: #f8fafc; border-radius: 12px; }
          
          .total-box { background: #1e293b; color: #fff; padding: 35px; border-radius: 24px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1); }
          .total-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; }
          .total-row:last-child { margin-bottom: 0; padding-top: 15px; border-top: 1px solid rgba(255,255,255,0.1); }
          .total-label { font-size: 10px; font-weight: 900; text-transform: uppercase; opacity: 0.6; }
          .total-value { font-size: 14px; font-weight: 700; }
          .grand-total { font-size: 26px; font-weight: 900; color: #fbbf24; }
          
          .stamp { position: absolute; bottom: 140px; left: 50px; width: 140px; height: 140px; opacity: 0.7; transform: rotate(-12deg); pointer-events: none; }
          .footer { margin-top: 100px; padding-top: 30px; border-top: 1px dashed #e2e8f0; text-align: center; font-size: 12px; font-weight: 700; color: #94a3b8; }
          
          @media print {
            body { padding: 0; }
            .card { border: none; max-width: 100%; }
            .total-box { background: #1e293b !important; -webkit-print-color-adjust: exact; }
          }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <div class="clinic-branding">
              ${safeLogoUrl ? `<img src="${safeLogoUrl}" class="logo-img" />` : `<h2>${safeClinicName}</h2>`}
              <div class="clinic-legal">
                <div>${safeLegalName}</div>
                <div>ს/კ: ${safeIdCode}</div>
                <div>მის: ${safeAddress}</div>
                <div>ტელ: ${safePhone}</div>
              </div>
            </div>
            <div class="invoice-info">
              <div class="title-label">ინვოისი</div>
              <div class="invoice-id">#INV-${safeOrderId}</div>
              <div class="date-val">${new Date(order.finalizedAt || Date.now()).toLocaleDateString('ka-GE')}</div>
            </div>
          </div>

          <div class="customer-section">
            <div>
              <div class="label">პაციენტი</div>
              <div class="value">${safePatientName}</div>
            </div>
            ${safePersonalId ? `
            <div>
              <div class="label">პირადი ნომერი</div>
              <div class="value">${safePersonalId}</div>
            </div>
            ` : ''}
            ${order.payerType === 'insurance' && (safeInsuranceCompany || insuranceAmount > 0) ? `
            <div>
              <div class="label">სადაზღვევო კომპანია</div>
              <div class="value">${safeInsuranceCompany || 'სადაზღვევო'}</div>
              ${safePolicyNum ? `<div style="font-size: 12px; color: #64748b;">პოლისი: ${safePolicyNum}</div>` : ''}
              ${safeApprovalCode ? `<div style="font-size: 12px; color: #64748b;">დასტურის კოდი: ${safeApprovalCode}</div>` : ''}
            </div>
            ` : ''}
          </div>

          <table>
            <thead>
              <tr>
                <th>აღწერა</th>
                <th style="text-align: center">რაოდ.</th>
                <th style="text-align: right">ფასი</th>
                <th style="text-align: right">ჯამი</th>
              </tr>
            </thead>
            <tbody>
              ${order.billedServices?.map(s => `
                <tr>
                  <td>
                    <span class="item-category">მომსახურება</span>
                    ${escapeHtml(s.name)}
                  </td>
                  <td style="text-align: center">1</td>
                  <td style="text-align: right">₾${Number(s.price).toFixed(2)}</td>
                  <td style="text-align: right; font-weight: 700; color: #0f172a;">₾${Number(s.price).toFixed(2)}</td>
                </tr>
              `).join('') || ''}
              ${order.extraMaterials?.map(m => `
                <tr>
                  <td>
                    <span class="item-category">დამატებითი მასალა</span>
                    ${escapeHtml(m.name)}
                  </td>
                  <td style="text-align: center">${escapeHtml(m.amount)} ${escapeHtml(m.unit || '')}</td>
                  <td style="text-align: right">₾${Number(m.pricePerUnit || 0).toFixed(2)}</td>
                  <td style="text-align: right; font-weight: 700; color: #0f172a;">₾${(Number(m.amount) * Number(m.pricePerUnit || 0)).toFixed(2)}</td>
                </tr>
              `).join('') || ''}
            </tbody>
          </table>

          <div class="summary-section">
            <div class="bank-info">
              <div class="label" style="margin-bottom: 15px;">საბანკო რეკვიზიტები</div>
              ${clinicData?.bankAccounts?.map(acc => `
                <div class="bank-item">
                  <div style="font-weight: 700; color: #1e293b; margin-bottom: 4px;">${escapeHtml(acc.bankName)}</div>
                  <div style="font-family: monospace; font-size: 12px; letter-spacing: 0.05em;">${escapeHtml(acc.iban)}</div>
                </div>
              `).join('') || '<div class="bank-item">---</div>'}
            </div>
            
            <div class="total-box">
              <div class="total-row">
                <span class="total-label">მომსახურება</span>
                <span class="total-value">₾${servicesAmount.toFixed(2)}</span>
              </div>
              <div class="total-row">
                <span class="total-label">დამატებითი ხარჯი</span>
                <span class="total-value">₾${materialsAmount.toFixed(2)}</span>
              </div>
              <div class="total-row" style="${vatAmount > 0 ? 'color: #fbbf24;' : 'opacity: 0.6;'}">
                <span class="total-label" style="color: inherit">დღგ (18%)</span>
                <span class="total-value">${vatAmount > 0 ? `₾${vatAmount.toFixed(2)}` : '0.00 ₾ (გათავისუფლებული)'}</span>
              </div>
              <div class="total-row" style="margin-top: 20px;">
                <span class="total-label">სულ ღირებულება</span>
                <span class="grand-total">₾${Number(order.price || 0).toFixed(2)}</span>
              </div>
              ${insuranceAmount > 0 ? `
              <div class="total-row" style="color: #60a5fa; margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.1);">
                <span class="total-label" style="color: inherit; opacity: 0.9;">სადაზღვევოს დაფარვა</span>
                <span class="total-value">-₾${insuranceAmount.toFixed(2)}</span>
              </div>
              <div class="total-row" style="color: #34d399; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.1);">
                <span class="total-label" style="color: inherit; opacity: 0.9;">პაციენტის თანაგადახდა</span>
                <span class="total-value" style="font-size: 18px; font-weight: 900;">₾${patientPayable.toFixed(2)}</span>
              </div>
              ` : ''}
            </div>
          </div>

          ${safeStampUrl ? `<img src="${safeStampUrl}" class="stamp" />` : ''}

          <div class="footer">გმადლობთ, რომ სარგებლობთ ჩვენი მომსახურებით!</div>
        </div>
        <script>
          window.onload = function() { 
            setTimeout(function() { window.print(); }, 200); 
          }
        </script>
      </body>
    </html>
  `;

  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

  if (isMobile || targetWindow) {
    const printWin = targetWindow || window.open('', '_blank');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(content);
      printWin.document.close();
      setTimeout(() => {
        try {
          printWin.focus();
          printWin.print();
        } catch (e) {
          console.error("Print error on mobile:", e);
        }
      }, 500);
      return Promise.resolve();
    }
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const pri = iframe.contentWindow;
  pri.document.open();
  pri.document.write(content);
  pri.document.close();

  return new Promise((resolve) => {
    setTimeout(() => {
      if (document.body.contains(iframe)) {
        document.body.removeChild(iframe);
      }
      resolve();
    }, 1500);
  });
};
