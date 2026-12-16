import React from "react";
import { useTranslation } from "react-i18next";

const IDLE_COPY = {
  en: {
    offlineTitle: "No requests yet",
    offlineBody: "Tap GO ONLINE to receive delivery requests near you.",
    onlineTitle: "Waiting for delivery requests",
    onlineBody: "New delivery requests will appear here and play an alert.",
    activeTitle: "No active deliveries",
    activeBody: "Accepted jobs will appear here while you complete them.",
    pin: "Pickup PIN ready",
    proof: "Proof photo",
    dropoff: "Dropoff confirm",
    tipVehicle: "Check your vehicle type below",
    tipDocs: "Keep documents up to date",
    tipZones: "Stay in busy zones when online",
    tipOpen: "Keep the app open in busy areas",
    tipAccept: "Accept quickly — offers expire",
    tipSheet: "Pull up this sheet anytime for today's stats",
  },
  fr: {
    offlineTitle: "Aucune demande pour le moment",
    offlineBody: "Appuyez sur GO ONLINE pour recevoir les demandes proches de vous.",
    onlineTitle: "En attente de demandes",
    onlineBody: "Les nouvelles demandes apparaîtront ici avec une alerte sonore.",
    activeTitle: "Aucune livraison en cours",
    activeBody: "Les commandes acceptées apparaîtront ici pendant la livraison.",
    pin: "Code de retrait prêt",
    proof: "Photo de preuve",
    dropoff: "Confirmation de livraison",
    tipVehicle: "Vérifiez le type de véhicule ci-dessous",
    tipDocs: "Gardez vos documents à jour",
    tipZones: "Restez dans les zones actives lorsque vous êtes en ligne",
    tipOpen: "Gardez l'application ouverte dans les zones actives",
    tipAccept: "Acceptez vite — les offres expirent",
    tipSheet: "Ouvrez cette fiche pour les statistiques du jour",
  },
  ar: {
    offlineTitle: "لا توجد طلبات بعد",
    offlineBody: "اضغط GO ONLINE لاستلام طلبات التوصيل القريبة منك.",
    onlineTitle: "بانتظار طلبات التوصيل",
    onlineBody: "ستظهر الطلبات الجديدة هنا مع تنبيه صوتي.",
    activeTitle: "لا توجد توصيلات جارية",
    activeBody: "ستظهر الطلبات المقبولة هنا أثناء تنفيذها.",
    pin: "رمز الاستلام جاهز",
    proof: "صورة الإثبات",
    dropoff: "تأكيد التسليم",
    tipVehicle: "تحقق من نوع المركبة أدناه",
    tipDocs: "حافظ على تحديث المستندات",
    tipZones: "ابق في المناطق النشطة عند الاتصال",
    tipOpen: "أبق التطبيق مفتوحاً في المناطق النشطة",
    tipAccept: "اقبل بسرعة — تنتهي العروض",
    tipSheet: "اسحب هذه البطاقة لعرض إحصاءات اليوم",
  },
};

function idleCopy(language) {
  const code = String(language || "en").toLowerCase();
  if (code.startsWith("ar")) return IDLE_COPY.ar;
  if (code.startsWith("fr")) return IDLE_COPY.fr;
  return IDLE_COPY.en;
}

export default function DeliveryCourierHomeIdle({ statusOnline, tab }) {
  const { i18n } = useTranslation();
  const copy = idleCopy(i18n.language);
  if (tab === "active") {
    return (
      <div className="cce-home-idle cce-home-idle--calm">
        <span className="cce-home-idle__icon" aria-hidden>
          ✓
        </span>
        <strong>{copy.activeTitle}</strong>
        <p>{copy.activeBody}</p>
        <div className="cce-home-idle__chips">
          <span>{copy.pin}</span>
          <span>{copy.proof}</span>
          <span>{copy.dropoff}</span>
        </div>
      </div>
    );
  }

  if (!statusOnline) {
    return (
      <div className="cce-home-idle cce-home-idle--offline">
        <span className="cce-home-idle__icon" aria-hidden>
          ⏻
        </span>
        <strong>{copy.offlineTitle}</strong>
        <p>{copy.offlineBody}</p>
        <ul className="cce-home-idle__tips">
          <li>{copy.tipVehicle}</li>
          <li>{copy.tipDocs}</li>
          <li>{copy.tipZones}</li>
        </ul>
      </div>
    );
  }

  return (
    <div className="cce-home-idle cce-home-idle--online">
      <span className="cce-home-idle__pulse" aria-hidden />
      <span className="cce-home-idle__icon cce-home-idle__icon--live" aria-hidden>
        📡
      </span>
      <strong>{copy.onlineTitle}</strong>
      <p>{copy.onlineBody}</p>
      <ul className="cce-home-idle__tips">
        <li>{copy.tipOpen}</li>
        <li>{copy.tipAccept}</li>
        <li>{copy.tipSheet}</li>
      </ul>
    </div>
  );
}
