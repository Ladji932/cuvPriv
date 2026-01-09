require("dotenv").config();
const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const nodemailer = require("nodemailer");
const PDFDocument = require("pdfkit");

const app = express();
app.use(express.json({ limit: "200kb" }));
app.use(cors());

/* =====================================================
   CONFIG PRICING
===================================================== */
const PRICING_CONFIG = {
  currency: "euros",
  pricingVersion: "TEST-2026-01-05",

  basePricePerBottle: {
    vin: { accessible: 19, best_seller: 27, premium: 39 },
    champagne: { accessible: 29, best_seller: 39, premium: 59 },
    sans_alcool: { accessible: 12, best_seller: 16, premium: 22 },
    biere: { accessible: 6, best_seller: 8, premium: 12 },
    huile_olive: { accessible: 10, best_seller: 14, premium: 20 },
    autres: { accessible: 15, best_seller: 20, premium: 30 },
  },

  packagingPerBox: { standard: 4, premium: 8 },

  optionsPerBox: {
    boxPersonalization: 2.5,
    messageCard: 1.0,
  },

  logisticsPerBox: {
    groupee: { handling: 1.2, shipping: 2.5 },
    individuelle: { handling: 2.0, shipping: 6.5 },
  },

  discountTiersByTotalBottles: [
    { min: 0, max: 36, rate: 0.0 },
    { min: 37, max: 99, rate: 0.05 },
    { min: 100, max: 249, rate: 0.08 },
    { min: 250, max: 499, rate: 0.12 },
    { min: 500, max: Infinity, rate: 0.15 },
  ],

  leadTiersByTotalBottles: [
    { min: 0, max: 11, tier: "retail", message: "Moins de 12 bouteilles : plutôt via le site particulier." },
    { min: 12, max: 36, tier: "b2b_direct", message: "12 à 36 bouteilles : commande B2B directe possible." },
    { min: 37, max: Infinity, tier: "enterprise_quote", message: "36+ bouteilles : devis personnalisé recommandé." },
  ],

  rules: {
    minBoxesForPersonalization: 10,
    packagingDefault: "standard",
    maxQuantity: 100000,
    maxBottlesPerBox: 24,
  },
};

/* =====================================================
   HELPERS
===================================================== */
function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function safeString(v) {
  if (typeof v !== "string") return "";
  return v.trim();
}

function isLikelyEmail(v) {
  if (typeof v !== "string") return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

function euro(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "-";
  return `${v.toFixed(2)} €`;
}

function getDiscountRateByTotalBottles(totalBottles) {
  for (const tier of PRICING_CONFIG.discountTiersByTotalBottles) {
    if (totalBottles >= tier.min && totalBottles <= tier.max) return tier.rate;
  }
  return 0;
}

function getLeadTier(totalBottles) {
  for (const t of PRICING_CONFIG.leadTiersByTotalBottles) {
    if (totalBottles >= t.min && totalBottles <= t.max) {
      return { tier: t.tier, message: t.message };
    }
  }
  return { tier: "unknown", message: "" };
}

/* =====================================================
   MAKE WEBHOOK (ORCHESTRATION – GROUP 5)
===================================================== */
async function pushLeadToMake(payload) {
  const url = process.env.MAKE_WEBHOOK_URL;
  if (!url) {
    console.warn("⚠️ MAKE_WEBHOOK_URL non défini – envoi ignoré");
    return;
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.error("❌ MAKE webhook error:", res.status, txt);
    } else {
      console.log("✅ Lead envoyé à Make (Group 5)");
    }
  } catch (e) {
    console.error("❌ MAKE webhook failed:", e.message);
  }
}

/* =====================================================
   MAILER + PDF
===================================================== */
function createGmailTransport() {
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });
}

function buildQuotePdfBuffer(quote) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 50, left: 50, right: 50, bottom: 50 },
      bufferPages: true,
    });

    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // -----------------------------
    // Helpers
    // -----------------------------
    const euro = (n) => {
      const v = Number(n);
      if (!Number.isFinite(v)) return "-";
      return `${v.toFixed(2)} €`;
    };

    const safe = (v) => (typeof v === "string" && v.trim() ? v.trim() : "-");

    const fmtDateFR = (d) =>
      new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(d);

    const mapProductType = (v) =>
      ({
        vin: "Vin",
        champagne: "Champagne",
        sans_alcool: "Sans alcool",
        biere: "Bière",
        huile_olive: "Huile d’olive",
        autres: "Autres",
      }[v] || safe(v));

    const mapStanding = (v) =>
      ({
        accessible: "Accessible",
        best_seller: "Best seller",
        premium: "Premium",
      }[v] || safe(v));

    const mapDelivery = (v) =>
      ({
        groupee: "Livraison groupée (une seule adresse)",
        individuelle: "Livraison individuelle (plusieurs adresses)",
      }[v] || safe(v));

    const boolLabel = (b) => (b ? "Oui" : "Non");

    const money = (n) => euro(n);

    const pageWidth = doc.page.width;
    const left = doc.page.margins.left;
    const right = pageWidth - doc.page.margins.right;
    const contentWidth = right - left;

    const COLOR = {
      text: "#111827",       // slate-900
      muted: "#6B7280",      // gray-500
      light: "#E5E7EB",      // gray-200
      bg: "#F9FAFB",         // gray-50
      accent: "#111827",     // noir sobre
    };

    const drawHr = (y) => {
      doc
        .save()
        .strokeColor(COLOR.light)
        .lineWidth(1)
        .moveTo(left, y)
        .lineTo(right, y)
        .stroke()
        .restore();
    };

    const drawPill = (x, y, w, h, text) => {
      doc.save();
      doc.roundedRect(x, y, w, h, 10).fill(COLOR.bg);
      doc
        .fillColor(COLOR.text)
        .font("Helvetica-Bold")
        .fontSize(10)
        .text(text, x + 10, y + 7, { width: w - 20, align: "center" });
      doc.restore();
    };

    // Table helpers
    const col = {
      desc: left,
      qty: left + contentWidth * 0.62,
      unit: left + contentWidth * 0.74,
      total: left + contentWidth * 0.87,
    };

    const rowHeight = 22;

    const drawTableHeader = (y) => {
      doc.save();
      doc.roundedRect(left, y, contentWidth, 26, 8).fill(COLOR.bg);
      doc.fillColor(COLOR.muted).font("Helvetica-Bold").fontSize(10);
      doc.text("Description", col.desc + 10, y + 8, { width: col.qty - col.desc - 14 });
      doc.text("Qté", col.qty, y + 8, { width: col.unit - col.qty - 6, align: "right" });
      doc.text("PU", col.unit, y + 8, { width: col.total - col.unit - 6, align: "right" });
      doc.text("Total", col.total, y + 8, { width: right - col.total - 6, align: "right" });
      doc.restore();
      return y + 36;
    };

    const drawRow = (y, { description, qty, unitPrice, lineTotal }, shaded = false) => {
      doc.save();
      if (shaded) {
        doc.roundedRect(left, y - 2, contentWidth, rowHeight, 6).fill("#FFFFFF");
      }
      doc.fillColor(COLOR.text).font("Helvetica").fontSize(10);

      doc.text(description, col.desc + 10, y + 4, {
        width: col.qty - col.desc - 14,
        ellipsis: true,
      });
      doc.text(String(qty), col.qty, y + 4, { width: col.unit - col.qty - 6, align: "right" });
      doc.text(money(unitPrice), col.unit, y + 4, { width: col.total - col.unit - 6, align: "right" });
      doc.text(money(lineTotal), col.total, y + 4, { width: right - col.total - 6, align: "right" });

      doc.restore();
      return y + rowHeight;
    };

    const drawTotalsBox = (y, totals) => {
      const boxW = contentWidth * 0.45;
      const boxX = right - boxW;
      const boxH = 92;

      doc.save();
      doc.roundedRect(boxX, y, boxW, boxH, 10).fill(COLOR.bg);
      doc.restore();

      const line = (label, value, yy, bold = false) => {
        doc.fillColor(COLOR.muted).font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(10);
        doc.text(label, boxX + 14, yy, { width: boxW * 0.55 });
        doc.fillColor(COLOR.text).font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(10);
        doc.text(value, boxX + 14, yy, { width: boxW - 28, align: "right" });
      };

      let yy = y + 14;
      line("Sous-total", money(totals.subtotal), yy);
      yy += 18;
      line("Remise", `- ${money(totals.discountAmount)}`, yy);
      yy += 18;
      line("Total HT", money(totals.total), yy, true);
      yy += 18;
      doc.save();
      doc.strokeColor(COLOR.light).moveTo(boxX + 14, yy + 6).lineTo(boxX + boxW - 14, yy + 6).stroke();
      doc.restore();
      yy += 16;
      doc.fillColor(COLOR.muted).font("Helvetica").fontSize(9);
      doc.text("TVA non incluse (selon situation)", boxX + 14, yy, { width: boxW - 28, align: "right" });

      return y + boxH;
    };

    // -----------------------------
    // Data (from your quote object)
    // -----------------------------
    const now = new Date();

    const quoteNumber =
      quote?.quoteNumber ||
      `CP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
        now.getDate()
      ).padStart(2, "0")}-${Math.floor(Math.random() * 9000 + 1000)}`;

    const clientName = safe(quote?.client?.name);
    const clientEmail = safe(quote?.client?.email);
    const clientPhone = safe(quote?.client?.phone);

    const q = Number(quote?.input?.quantity || 0);
    const unitPrice = Number(quote?.prices?.unitPrice || 0);
    const total = Number(quote?.prices?.totalPrice || 0);

    // Estimation de remise si tu veux l’afficher proprement :
    // subtotal = unitPriceBeforeDiscount * qty.
    // Mais tu n’as pas ce champ aujourd’hui → on fait un affichage cohérent:
    // - on considère subtotal = total et remise = 0 si non calculable.
    const subtotal = total; // fallback
    const discountAmount = 0;

    const productLine = `${mapProductType(quote?.input?.productType)} — ${mapStanding(
      quote?.input?.standing
    )}`;

    const delivery = mapDelivery(quote?.input?.deliveryType);
    const opt = quote?.input?.options || {};
    const optionsText = [
      `Personnalisation coffret : ${boolLabel(!!opt.boxPersonalization)}`,
      `Carte message : ${boolLabel(!!opt.messageCard)}`,
    ].join(" • ");

    // -----------------------------
    // HEADER (brand)
    // -----------------------------
    // Brand name (tu peux remplacer par ton nom)
    const BRAND = process.env.PDF_BRAND_NAME || "Cuvée Privée";
    const BRAND_LINE2 = process.env.PDF_BRAND_TAGLINE || "Coffrets cadeaux B2B";
    const BRAND_ADDR = process.env.PDF_BRAND_ADDRESS || "—";
    const BRAND_EMAIL = process.env.PDF_BRAND_EMAIL || (process.env.MAIL_FROM || process.env.GMAIL_USER || "—");
    const BRAND_PHONE = process.env.PDF_BRAND_PHONE || "—";
    const BRAND_SIRET = process.env.PDF_BRAND_SIRET || "";

    // Top line
    doc.fillColor(COLOR.text).font("Helvetica-Bold").fontSize(18).text(BRAND, left, 50, { width: contentWidth });
    doc.fillColor(COLOR.muted).font("Helvetica").fontSize(10).text(BRAND_LINE2, left, 72);

    // Right side: DEVIS pill
    drawPill(right - 90, 48, 90, 26, "DEVIS");

    // Company infos
    doc
      .fillColor(COLOR.muted)
      .font("Helvetica")
      .fontSize(9)
      .text(`${BRAND_ADDR}\n${BRAND_EMAIL} • ${BRAND_PHONE}${BRAND_SIRET ? `\nSIRET : ${BRAND_SIRET}` : ""}`, left, 92, {
        width: contentWidth * 0.55,
      });

    // Quote meta (right)
    doc
      .fillColor(COLOR.text)
      .font("Helvetica-Bold")
      .fontSize(10)
      .text("Référence", right - 220, 92, { width: 220, align: "right" });
    doc.fillColor(COLOR.muted).font("Helvetica").fontSize(10).text(quoteNumber, right - 220, 107, { width: 220, align: "right" });

    doc.fillColor(COLOR.text).font("Helvetica-Bold").fontSize(10).text("Date", right - 220, 126, { width: 220, align: "right" });
    doc.fillColor(COLOR.muted).font("Helvetica").fontSize(10).text(fmtDateFR(now), right - 220, 141, { width: 220, align: "right" });

    drawHr(165);

    // -----------------------------
    // CLIENT BLOCK
    // -----------------------------
    doc.fillColor(COLOR.text).font("Helvetica-Bold").fontSize(11).text("Client", left, 180);
    doc
      .fillColor(COLOR.muted)
      .font("Helvetica")
      .fontSize(10)
      .text(`${clientName}\n${clientEmail}${clientPhone !== "-" ? `\n${clientPhone}` : ""}`, left, 198, {
        width: contentWidth * 0.48,
      });

    doc.fillColor(COLOR.text).font("Helvetica-Bold").fontSize(11).text("Détails", left + contentWidth * 0.55, 180);
    doc
      .fillColor(COLOR.muted)
      .font("Helvetica")
      .fontSize(10)
      .text(`${delivery}\n${optionsText}`, left + contentWidth * 0.55, 198, {
        width: contentWidth * 0.45,
      });

    // -----------------------------
    // TABLE
    // -----------------------------
    let y = 260;
    y = drawTableHeader(y);

    y = drawRow(
      y,
      {
        description: `Coffret cadeau – ${productLine}`,
        qty: q || "-",
        unitPrice: unitPrice,
        lineTotal: total,
      },
      true
    );

    // Comment (if any)
    const comment = typeof quote?.input?.comment === "string" ? quote.input.comment.trim() : "";
    if (comment) {
      y += 10;
      doc.fillColor(COLOR.text).font("Helvetica-Bold").fontSize(10).text("Commentaire", left, y);
      y += 14;
      doc.fillColor(COLOR.muted).font("Helvetica").fontSize(10).text(comment, left, y, {
        width: contentWidth,
      });
      y = doc.y + 8;
    }

    // -----------------------------
    // TOTALS
    // -----------------------------
    y += 20;
    y = drawTotalsBox(y, { subtotal, discountAmount, total });

    // Lead message (optional)
    if (quote?.leadMessage) {
      y += 18;
      doc.fillColor(COLOR.text).font("Helvetica-Bold").fontSize(10).text("Note", left, y);
      y += 14;
      doc.fillColor(COLOR.muted).font("Helvetica").fontSize(10).text(String(quote.leadMessage), left, y, {
        width: contentWidth,
      });
      y = doc.y;
    }

    // -----------------------------
    // FOOTER (terms)
    // -----------------------------
    const footerY = Math.max(y + 30, doc.page.height - doc.page.margins.bottom - 90);

    drawHr(footerY);

    doc.fillColor(COLOR.muted).font("Helvetica").fontSize(9).text(
      [
        "Validité du devis : 14 jours à compter de la date d’émission.",
        "Délais & disponibilités confirmés à la commande.",
        "Ce document est une estimation B2B non contractuelle (sauf mention contraire).",
      ].join("\n"),
      left,
      footerY + 12,
      { width: contentWidth }
    );

    // Page numbers
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.fillColor(COLOR.muted).font("Helvetica").fontSize(9).text(
        `Page ${i + 1} / ${range.count}`,
        left,
        doc.page.height - doc.page.margins.bottom + 20,
        { width: contentWidth, align: "center" }
      );
    }

    doc.end();
  });
}

async function sendQuoteEmail({ to, quote, subject }) {
  if (!isLikelyEmail(to)) throw new Error("Email invalide");

  const transporter = createGmailTransport();
  const pdfBuffer = await buildQuotePdfBuffer(quote);

  return transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.GMAIL_USER,
    to,
    subject,
    text: `Bonjour,\n\nVeuillez trouver votre devis en pièce jointe.\n\nTotal: ${euro(quote.prices.totalPrice)}\n`,
    attachments: [{ filename: "devis.pdf", content: pdfBuffer }],
  });
}

/* =====================================================
   ROUTES
===================================================== */
const quoteLimiter = rateLimit({ windowMs: 60 * 1000, max: 30 });

app.post("/api/quote", quoteLimiter, async (req, res) => {
  const email = safeString(req.body.email);

  const client = {
    name: safeString(req.body.name),
    email,
    phone: safeString(req.body.phone),
  };

  const quantity = Number(req.body.quantity);
  const bottlesPerBox = 1;
  const totalBottles = quantity * bottlesPerBox;

  const base = PRICING_CONFIG.basePricePerBottle[req.body.productType]?.[req.body.standing];
  const discount = getDiscountRateByTotalBottles(totalBottles);

  const unitPrice = base * bottlesPerBox * (1 - discount);
  const totalPrice = unitPrice * quantity;

  const lead = getLeadTier(totalBottles);

  const quote = {
    pricingVersion: PRICING_CONFIG.pricingVersion,
    currency: PRICING_CONFIG.currency,
    client,
    input: req.body,
    prices: {
      unitPrice: round2(unitPrice),
      totalPrice: round2(totalPrice),
    },
    leadTier: lead.tier,
    leadMessage: lead.message,
  };

  let mail = { sent: false };

  try {
    if (email) {
      await sendQuoteEmail({
        to: email,
        quote,
        subject: "Votre devis B2B – Cuvée Privée",
      });
      mail = { sent: true, to: email };
    }
  } catch (e) {
    mail = { sent: false, error: e.message };
  }

  // 🔗 ORCHESTRATION MAKE (Google Sheets / CRM)
  await pushLeadToMake({
    createdAt: new Date().toISOString(),
    group: "Group 5",
    client,
    input: quote.input,
    prices: quote.prices,
    leadTier: quote.leadTier,
    leadMessage: quote.leadMessage,
    pricingVersion: quote.pricingVersion,
    mail,
  });

  res.json({ quote, mail });
});

/* =====================================================
   START SERVER
===================================================== */
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`[quote-service] listening on http://localhost:${PORT}`);
  console.log(`[quote-service] pricingVersion=${PRICING_CONFIG.pricingVersion}`);
});
