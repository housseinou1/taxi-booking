import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import authenticatedApi from "../auth/authenticatedApi";
import { getAppType } from "../native/platform";
import { API_URL } from "../apiConfig";
import "./ambassador.css";
import { tr } from "../i18nText";

const COPY = {
  en: {
    title: "Invite & Earn",
    tagline: "Invite, Earn & Grow with YALA.",
    brand: "YALA AMBASSADOR PROGRAM",
    code: "Your referral code",
    share: "Share referral",
    total: "Referred users",
    pending: "Pending",
    validated: "Validated",
    rejected: "Rejected",
    progress: "Progress to next reward",
    available: "Available rewards",
    lifetime: "Lifetime rewards",
    level: "Ambassador level",
    none: "No level yet",
    history: "Withdrawal history",
    withdraw: "Withdraw reward",
    method: "Payment method",
    destination: "Account number",
    amount: "Amount (MRU)",
    points: "points",
    empty: "No withdrawals yet.",
  },
  fr: {
    title: "Invitez et gagnez",
    tagline: "Invitez, gagnez et grandissez avec YALA.",
    brand: "YALA AMBASSADOR PROGRAM",
    code: "Votre code de parrainage",
    share: "Partager",
    total: "Personnes invitées",
    pending: "En attente",
    validated: "Validées",
    rejected: "Refusées",
    progress: "Progression vers la prochaine récompense",
    available: "Récompenses disponibles",
    lifetime: "Récompenses cumulées",
    level: "Niveau ambassadeur",
    none: "Pas encore de niveau",
    history: "Historique des retraits",
    withdraw: "Retirer la récompense",
    method: "Moyen de paiement",
    destination: "Numéro de compte",
    amount: "Montant (MRU)",
    points: "points",
    empty: "Aucun retrait.",
  },
  ar: {
    title: "ادعُ واربح",
    tagline: "ادعُ أصدقاءك، اربح وانمُ مع يالا.",
    brand: "برنامج يالا للسفراء",
    code: "رمز الإحالة",
    share: "مشاركة الإحالة",
    total: "المدعوون",
    pending: "قيد الانتظار",
    validated: "مؤكدة",
    rejected: "مرفوضة",
    progress: "التقدم نحو المكافأة التالية",
    available: "المكافآت المتاحة",
    lifetime: "إجمالي المكافآت",
    level: "مستوى السفير",
    none: "لا يوجد مستوى بعد",
    history: "سجل السحوبات",
    withdraw: "سحب المكافأة",
    method: "وسيلة الدفع",
    destination: "رقم الحساب",
    amount: "المبلغ (أوقية)",
    points: "نقطة",
    empty: "لا توجد سحوبات.",
  },
};

const LABELS = { driver: "YALA Driver", rider: "YALA Rider", courier: "YALA Delivery" };

function textFor(language) {
  if (language && language.startsWith("ar")) return COPY.ar;
  if (language && language.startsWith("fr")) return COPY.fr;
  return COPY.en;
}

export default function AmbassadorDashboard() {
  const { i18n } = useTranslation();
  const copy = textFor(i18n.language);
  const app = getAppType() || "rider";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [target, setTarget] = useState(app === "delivery" ? "delivery" : app === "driver" ? "driver" : "rider");
  const [form, setForm] = useState({ method: "bankily", destination: "", amount: "" });
  const [notice, setNotice] = useState("");

  useEffect(() => {
    authenticatedApi.get(`${API_URL}/ambassadors/me/`).then((response) => {
      setData(response.data);
    }).catch(() => setError("Ambassador profile could not be loaded."));
  }, []);

  const link = data?.links?.[target] || "";
  const qr = data?.qr_svg?.[target] || "";
  const direction = i18n.language && i18n.language.startsWith("ar") ? "rtl" : "ltr";

  const shareText = useMemo(() => `${copy.tagline} ${link}`, [copy.tagline, link]);

  async function share(kind) {
    if (kind === "copy") {
      await navigator.clipboard.writeText(link);
      setNotice(link);
      return;
    }
    if (kind === "native" && navigator.share) {
      await navigator.share({ title: copy.brand, text: copy.tagline, url: link });
      return;
    }
    const urls = {
      whatsapp: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`,
      sms: `sms:?body=${encodeURIComponent(shareText)}`,
      email: `mailto:?subject=${encodeURIComponent(copy.brand)}&body=${encodeURIComponent(shareText)}`,
    };
    window.open(urls[kind], "_blank", "noopener,noreferrer");
  }

  async function withdraw(event) {
    event.preventDefault();
    setNotice("");
    try {
      await authenticatedApi.post(`${API_URL}/ambassadors/withdraw/`, {
        ...form,
        idempotency_key: `wd-${Date.now()}`,
      });
      const response = await authenticatedApi.get(`${API_URL}/ambassadors/me/`);
      setData(response.data);
      setNotice(copy.withdraw);
    } catch (err) {
      setNotice(err?.response?.data?.detail || tr("ui.withdrawal_was_not_accepted", "Withdrawal was not accepted."));
    }
  }

  if (!data) {
    return <main className={`ambassador ambassador--${app}`} dir={direction}><p>{error || "..."}</p></main>;
  }

  return (
    <main className={`ambassador ambassador--${app}`} dir={direction}>
      <p className="ambassador__brand">{copy.brand}</p>
      <h1>{copy.title}</h1>
      <p>{copy.tagline}</p>
      <section className="ambassador__card">
        <span>{copy.code}</span>
        <strong>{data.code}</strong>
        <div className="ambassador__targets">
          {["rider", "driver", "delivery"].map((item) => (
            <button key={item} type="button" className={item === target ? "is-active" : ""} onClick={() => setTarget(item)}>
              {item === "delivery" ? "YALA Delivery" : item === "driver" ? "YALA Driver" : "YALA Rider"}
            </button>
          ))}
        </div>
        {qr ? <div className="ambassador__qr" dangerouslySetInnerHTML={{ __html: qr }} /> : null}
        <div className="ambassador__share">
          <button type="button" onClick={() => share("whatsapp")}>{tr("ui.whatsapp", "WhatsApp")}</button>
          <button type="button" onClick={() => share("facebook")}>{tr("ui.facebook", "Facebook")}</button>
          <button type="button" onClick={() => share("sms")}>SMS</button>
          <button type="button" onClick={() => share("email")}>{tr("ui.email", "Email")}</button>
          <button type="button" onClick={() => share("copy")}>{tr("ui.copy_link", "Copy link")}</button>
          <button type="button" onClick={() => share("native")}>{copy.share}</button>
        </div>
      </section>
      <section className="ambassador__stats">
        <div><span>{copy.total}</span><strong>{data.counts.total}</strong></div>
        <div><span>{copy.pending}</span><strong>{data.counts.pending}</strong></div>
        <div><span>{copy.validated}</span><strong>{data.counts.validated}</strong></div>
        <div><span>{copy.rejected}</span><strong>{data.counts.rejected}</strong></div>
      </section>
      <section className="ambassador__card">
        <span>{copy.level}</span>
        <strong>{data.level || copy.none}</strong>
        <p>{data.lifetime_points} {copy.points}</p>
      </section>
      {Object.entries(data.categories).map(([key, row]) => (
        <section className="ambassador__card" key={key}>
          <strong>{LABELS[key]}</strong>
          <p>{row.points_available} {copy.points}</p>
          <p>{copy.progress}: {row.progress_points} / {row.point_threshold}</p>
          <p>{row.points_per_referral} {copy.points} · {row.reward_mru} MRU</p>
        </section>
      ))}
      <section className="ambassador__stats">
        <div><span>{copy.available}</span><strong>{data.rewards_available_mru} MRU</strong></div>
        <div><span>{copy.lifetime}</span><strong>{data.rewards_lifetime_mru} MRU</strong></div>
      </section>
      <form className="ambassador__card" onSubmit={withdraw}>
        <strong>{copy.withdraw}</strong>
        <label>{copy.method}
          <select value={form.method} onChange={(event) => setForm({ ...form, method: event.target.value })}>
            <option value="bankily">{tr("ui.bankily", "Bankily")}</option>
            <option value="masrvi">{tr("ui.masrvi", "Masrvi")}</option>
            <option value="sedad">{tr("ui.sedad_manual_payout", "Sedad (manual payout)")}</option>
          </select>
        </label>
        <label>{copy.destination}
          <input value={form.destination} onChange={(event) => setForm({ ...form, destination: event.target.value })} required />
        </label>
        <label>{copy.amount}
          <input value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} inputMode="decimal" required />
        </label>
        <button type="submit">{copy.withdraw}</button>
        {notice ? <p>{notice}</p> : null}
      </form>
      <section className="ambassador__card">
        <strong>{copy.history}</strong>
        {data.withdrawals.length === 0 ? <p>{copy.empty}</p> : data.withdrawals.map((item) => (
          <p key={item.id}>{item.created_at.slice(0, 10)} · {item.method} · {item.amount_mru} MRU · {item.status}</p>
        ))}
      </section>
    </main>
  );
}
