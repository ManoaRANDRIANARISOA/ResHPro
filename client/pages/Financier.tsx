import React, { useMemo, useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Box,
  Button,
  Chip,
  Grid,
  Paper,
  Stack,
  TextField,
  Typography,
  Select,
  MenuItem,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  Autocomplete,
  Tooltip as MuiTooltip,
  Slider,
  InputAdornment,
  Alert,
  Tabs,
  Tab,
  Checkbox,
  FormControlLabel,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  ToggleButtonGroup,
  ToggleButton,
} from "@mui/material";
import {
  Add,
  Print,
  Edit,
  Delete,
  CheckCircle,
  Receipt,
  Search,
  Settings,
  FlightTakeoff,
  Person,
  Phone,
  Email,
  CalendarToday,
  Payment,
  Close,
  FileDownload,
  LocalOffer,
  TrendingUp,
  TrendingDown,
  AccountBalanceWallet,
  People,
  Inventory2,
  Lock,
  CloudUpload,
  ExpandMore,
  ViewList,
  FolderSpecial,
  WarningAmber,
  Description,
  HourglassEmpty,
  ErrorOutline,
  Cancel,
  Hotel,
  Restaurant,
  Event as EventIcon,
} from "@mui/icons-material";
import { useAuth } from "@/contexts/AuthContext";
import { useRBAC } from "@/hooks/useRBAC";
import {
  useCreateFacture,
  useFactures,
  usePaiements,
  useRecordPaiement,
  useClients,
  useUpdateFactureStatut,
  useUpdateFacture,
  useDeleteFacture,
  useValidateProforma,
  useChambres,
  useHebergementReservations,
  useRestoReservations,
  useBulletinsPaie,
  useAvancesSalaire,
  useStockProduits,
  useGenerateHebergementInvoice,
} from "@/services/api";
import {
  Facture,
  FactureLigne,
  Client,
  Paiement,
  TypePaiement,
  isProformaDocument,
  isReservationUninvoiced,
  getActiveProforma,
} from "@shared/api";
import { toHotelYMD } from "@shared/hotelDates";
import {
  computeFacturePaymentSummary,
  computeTreasuryFlowsForPeriod,
} from "@shared/domain/paiements";
import { exportToCSV, exportToPDF, printFacturePro } from "@/lib/export";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  Tooltip,
  LineChart,
  Line,
  TooltipProps,
} from "recharts";
import { useTenant } from "@/contexts/TenantContext";
import { doc, updateDoc, setDoc } from "firebase/firestore";
import { db } from "@/services/firebase";
import { updateTenantDoc } from "@/services/firestore/utils";
import {
  eachDayOfInterval,
  startOfMonth,
  endOfMonth,
  subDays,
  format,
} from "date-fns";
import { fr } from "date-fns/locale";
import { useAnimatedToast } from "@/components/ui/AnimatedToast";

function parseSafeDateToYMD(raw: any, fallback = ""): string {
  if (!raw) return fallback;
  try {
    const d =
      typeof raw?.toDate === "function"
        ? raw.toDate()
        : typeof raw?.seconds === "number"
        ? new Date(raw.seconds * 1000)
        : new Date(raw);
    if (isNaN(d.getTime())) return fallback;
    return format(d, "yyyy-MM-dd");
  } catch {
    return fallback;
  }
}

function toSafeIsoDate(ymd: string, fallbackIso?: string): string | undefined {
  if (!ymd || !ymd.trim()) return fallbackIso;
  const d = new Date(ymd);
  if (isNaN(d.getTime())) return fallbackIso;
  return d.toISOString();
}

// Custom tooltip pour afficher les données des graphiques
function CustomTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (active && payload && payload.length) {
    return (
      <Box sx={{ bgcolor: 'background.paper', p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2, boxShadow: 2 }}>
        <Typography variant="caption" fontWeight={800} color="text.secondary">{label}</Typography>
        {payload.map((entry, index) => (
          <Typography key={index} variant="body2" sx={{ color: entry.color, fontWeight: 700 }}>
            {entry.name === 'taux' && `Taux: ${entry.value}%`}
            {entry.name === 'reservations' && `Réservations: ${entry.value}`}
            {entry.name === 'revenus' && `Revenus: ${Number(entry.value).toLocaleString('fr-FR')} Ar`}
          </Typography>
        ))}
      </Box>
    );
  }
  return null;
}

const PAYMENT_MODES: { value: string; label: string }[] = [
  { value: "especes", label: "Espèces" },
  { value: "mobile_money", label: "Mobile Money (MVola / Airtel / Orange)" },
  { value: "carte", label: "Carte bancaire (TPE)" },
  { value: "virement", label: "Virement bancaire" },
  { value: "cheque", label: "Chèque bancaire" },
];

function getPaymentLabel(mode?: string) {
  if (!mode) return "Non précisé";
  const found = PAYMENT_MODES.find(m => m.value === mode);
  return found ? found.label : mode;
}

function StatutBadge({ f }: { f: Facture }) {
  if (f.statut === "annulee") {
    return <Chip size="small" sx={{ bgcolor: "#f1f5f9", color: "#64748b", fontWeight: 600 }} label={isProformaDocument(f) ? "Proforma Annulée" : "Annulée"} />;
  }
  if (isProformaDocument(f)) {
    return <Chip size="small" sx={{ bgcolor: "#fef3c7", color: "#b45309", fontWeight: 700, border: "1px solid #fde68a" }} label={f.typeDocument === "devis" ? "📝 Devis" : "📋 Proforma"} />;
  }
  if (f.statut === "payee") {
    return <Chip size="small" sx={{ bgcolor: "#dcfce7", color: "#166534", fontWeight: 700, border: "1px solid #bbf7d0" }} label="Payée" />;
  }
  const now = new Date();
  const overdue = !!f.dueDate && now > new Date(f.dueDate);
  if (overdue) {
    return <Chip size="small" sx={{ bgcolor: "#fee2e2", color: "#991b1b", fontWeight: 700, border: "1px solid #fecaca" }} label="En retard" />;
  }
  return <Chip size="small" sx={{ bgcolor: "#e0f2fe", color: "#0369a1", fontWeight: 700, border: "1px solid #bae6fd" }} label="Envoyée" />;
}

export default function Financier() {
  const { data: factures } = useFactures();
  const { data: clients } = useClients();
  const { data: restoAll } = useRestoReservations();
  const { data: hebergementAll } = useHebergementReservations();
  const { data: chambresData } = useChambres();
  const { tenantId, config, publicConfig, refreshConfig } = useTenant();
  const { showToast, ToastContainer } = useAnimatedToast();

  const isRHActive = Boolean(
    config?.modules?.rhPlanningPaie ?? (tenantId === "kanana" || tenantId === "demo")
  );
  const currentMonth = format(new Date(), "yyyy-MM");
  const { data: bulletinsRH = [] } = useBulletinsPaie(isRHActive ? currentMonth : undefined);
  const { data: avancesRH = [] } = useAvancesSalaire(isRHActive ? currentMonth : undefined);
  const { data: stockProduits = [] } = useStockProduits();
  const { data: allPaiements = [] } = usePaiements();

  const create = useCreateFacture();
  const recordPaiement = useRecordPaiement();
  const generateInvoiceMutation = useGenerateHebergementInvoice();
  const updateStatut = useUpdateFactureStatut();
  const updateFacture = useUpdateFacture();
  const deleteFacture = useDeleteFacture();
  const validateProforma = useValidateProforma();
  const [searchParams] = useSearchParams();

  // Droits d'accès : seuls Direction et Admin ont le droit de modifier une facture déjà émise, changer son type, la supprimer ou modifier la fiscalité
  const { role, isDircom } = useRBAC();
  const { user } = useAuth();
  const userEmail = (user?.email || "").toLowerCase();
  const canModifyInvoice = (role === "admin" || role === "direction" || Boolean(user?.superAdmin)) && !isDircom;
  const dircomScope = config?.policies?.dircomScope ?? "all";
  const billingMode = config?.policies?.billingMode ?? "per_stay";
  const restrictDircomToOwn = isDircom && dircomScope === "own";

  // Réservations initiées par l'utilisateur connecté (pour le cloisonnement DirCom)
  const { data: hebergementReservations } = useHebergementReservations();
  const myReservationIds = useMemo(() => {
    const set = new Set<string>();
    if (!userEmail) return set;
    (hebergementReservations || []).forEach((r) => {
      if ((r.createdBy || "").toLowerCase() === userEmail) {
        set.add(r.id);
      }
    });
    return set;
  }, [hebergementReservations, userEmail]);

  // Filtres
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "emise" | "payee" | "annulee" | "retard" | "proforma" | "a_facturer">("all");
  const [sourceFilter, setSourceFilter] = useState<"all" | "Hebergement" | "Restaurant" | "Evenement">("all");
  const [agencyFilter, setAgencyFilter] = useState<"all" | "with_agency" | "direct">("all");
  const [selectedSpecificAgency, setSelectedSpecificAgency] = useState<string>("all");
  const [listMode, setListMode] = useState<"flat" | "by_agency">("flat");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedUninvoicedResId, setSelectedUninvoicedResId] = useState<string | null>(null);

  // Réservations hébergement sans facture définitive émise (harmonisé ADR-001 billingMode & dircomScope)
  const uninvoicedReservations = useMemo(() => {
    let allRes = hebergementReservations || [];
    if (restrictDircomToOwn) {
      allRes = allRes.filter((r) => (r.createdBy || "").toLowerCase() === userEmail);
    }
    const allFac = factures || [];

    let unbilled = allRes.filter((r) => isReservationUninvoiced(r, allFac, billingMode));

    if (q.trim()) {
      const query = q.trim().toLowerCase();
      unbilled = unbilled.filter((r) => {
        const cNom = clients?.find((c) => c.id === r.clientId)?.nom || (r as any).clientNom || "";
        return cNom.toLowerCase().includes(query) || (r.notes || "").toLowerCase().includes(query);
      });
    }

    return unbilled
      .map((r) => {
        const activeProforma = getActiveProforma(r, allFac);
        return {
          ...r,
          hasActiveProforma: Boolean(activeProforma),
          activeProforma,
        };
      })
      .sort((a, b) => new Date(b.dateDebut).getTime() - new Date(a.dateDebut).getTime());
  }, [hebergementReservations, factures, restrictDircomToOwn, billingMode, userEmail, q, clients]);

  const selectedUninvoicedRes = useMemo(() => {
    return (
      uninvoicedReservations.find((r) => r.id === selectedUninvoicedResId) ||
      uninvoicedReservations[0] ||
      null
    );
  }, [uninvoicedReservations, selectedUninvoicedResId]);

  // Configuration de l'établissement dynamique
  const tenantFiscalConfig = useMemo(() => {
    return {
      nom: config?.nom || publicConfig?.nom || "Établissement",
      logoUrl: config?.logoUrl || publicConfig?.logoUrl || "",
      nif: config?.nif || publicConfig?.nif || "À fournir par le client",
      stat: config?.stat || publicConfig?.stat || "À fournir par le client",
      rcs: config?.rcs || publicConfig?.rcs || "",
      adresse: config?.adresse || publicConfig?.adresse || "",
      rib: config?.rib || publicConfig?.rib || "",
      nomCompte: config?.nomCompte || publicConfig?.nomCompte || "",
      mvola: config?.mvola || publicConfig?.mvola || "",
      nomCompteMvola: (config as any)?.nomCompteMvola || (publicConfig as any)?.nomCompteMvola || "",
      ordreReglement: (((config as any)?.ordreReglement || (publicConfig as any)?.ordreReglement || "mvola_first") as "mvola_first" | "rib_first"),
      conditionsReglementNotes: (config as any)?.conditionsReglementNotes || (publicConfig as any)?.conditionsReglementNotes || "",
      cachetSignatureUrl: config?.cachetSignatureUrl || publicConfig?.cachetSignatureUrl || "",
      telephone: config?.telephone || publicConfig?.telephone || "",
      email: config?.email || publicConfig?.email || "",
      invoicePrefix: config?.invoicePrefix || "FAC",
      currencySymbol: config?.currencySymbol || "Ar",
    };
  }, [config, publicConfig]);

  // Modales
  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editingFactureId, setEditingFactureId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [includeSignature, setIncludeSignature] = useState(true);

  // Formulaire établissement (NIF, STAT, etc.)
  const [tenantForm, setTenantForm] = useState({
    nom: "",
    nif: "",
    stat: "",
    rcs: "",
    adresse: "",
    rib: "",
    nomCompte: "",
    mvola: "",
    nomCompteMvola: "",
    ordreReglement: "mvola_first" as "mvola_first" | "rib_first",
    conditionsReglementNotes: "",
    cachetSignatureUrl: "",
    telephone: "",
    email: "",
  });

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [imageLoadError, setImageLoadError] = useState(false);

  function cleanImageUrl(url: string) {
    const trimmed = url.trim();
    const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (driveMatch && driveMatch[1]) {
      return `https://drive.google.com/uc?export=view&id=${driveMatch[1]}`;
    }
    if (trimmed.includes("dropbox.com") && trimmed.includes("dl=0")) {
      return trimmed.replace("dl=0", "raw=1");
    }
    return trimmed;
  }

  function handleCachetUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert("Le fichier est trop volumineux (maximum 5 Mo).");
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const maxW = 400;
        const maxH = 200;
        let w = img.width;
        let h = img.height;
        if (w > maxW || h > maxH) {
          const ratio = Math.min(maxW / w, maxH / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL("image/png");
          setTenantForm((prev) => ({ ...prev, cachetSignatureUrl: dataUrl }));
          setImageLoadError(false);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  useEffect(() => {
    if (tenantFiscalConfig) {
      setTenantForm({
        nom: tenantFiscalConfig.nom,
        nif: tenantFiscalConfig.nif === "À fournir par le client" ? "" : tenantFiscalConfig.nif,
        stat: tenantFiscalConfig.stat === "À fournir par le client" ? "" : tenantFiscalConfig.stat,
        rcs: tenantFiscalConfig.rcs,
        adresse: tenantFiscalConfig.adresse,
        rib: tenantFiscalConfig.rib || "",
        nomCompte: tenantFiscalConfig.nomCompte || "",
        mvola: tenantFiscalConfig.mvola || "",
        nomCompteMvola: tenantFiscalConfig.nomCompteMvola || "",
        ordreReglement: tenantFiscalConfig.ordreReglement || "mvola_first",
        conditionsReglementNotes: tenantFiscalConfig.conditionsReglementNotes || "",
        cachetSignatureUrl: tenantFiscalConfig.cachetSignatureUrl || "",
        telephone: tenantFiscalConfig.telephone,
        email: tenantFiscalConfig.email,
      });
    }
  }, [tenantFiscalConfig]);

  // Formulaire Facture
  const [formClient, setFormClient] = useState<{
    clientId: string;
    clientNom: string;
    clientTelephone: string;
    clientEmail: string;
    clientAdresse: string;
    agenceVoyage: string;
  }>({
    clientId: "",
    clientNom: "",
    clientTelephone: "",
    clientEmail: "",
    clientAdresse: "",
    agenceVoyage: "",
  });

  const [formMeta, setFormMeta] = useState<{
    typeDocument: "facture" | "proforma" | "devis";
    source: Facture["source"];
    modePaiement: string;
    statut: Facture["statut"];
    date: string;
    dueDate: string;
    datePaiement: string;
    remisePourcentage: number;
    accompte: number;
    methodePaiementAccompte: string;
    notes: string;
  }>({
    typeDocument: "facture",
    source: "Hebergement",
    modePaiement: "especes",
    statut: "emise",
    date: format(new Date(), "yyyy-MM-dd"),
    dueDate: format(new Date(Date.now() + 15 * 86400000), "yyyy-MM-dd"),
    datePaiement: "",
    remisePourcentage: 0,
    accompte: 0,
    methodePaiementAccompte: "especes",
    notes: "",
  });

  const [formLignes, setFormLignes] = useState<FactureLigne[]>([
    { description: "Nuitée Standard", qte: 1, pu: 120000 },
  ]);

  // Liste filtrée
  const clientIdParam = searchParams.get("clientId");
  const list = useMemo(() => {
    let base = (factures || []).filter((f) => {
      const nom = (f.clientNom || "").toLowerCase();
      const num = (f.numero || "").toLowerCase();
      const matchQ =
        nom.includes(q.toLowerCase()) ||
        num.includes(q.toLowerCase()) ||
        (f.agenceVoyage && f.agenceVoyage.toLowerCase().includes(q.toLowerCase())) ||
        (f.clientTelephone && f.clientTelephone.includes(q));
      return matchQ;
    });

    if (clientIdParam) {
      const client = (clients || []).find((c) => c.id === clientIdParam);
      if (client) base = base.filter((f) => f.clientNom === client.nom || f.clientId === client.id);
    }

    if (sourceFilter !== "all") base = base.filter((f) => f.source === sourceFilter);

    if (agencyFilter === "with_agency") {
      base = base.filter((f) => !!f.agenceVoyage && f.agenceVoyage.trim().length > 0);
      if (selectedSpecificAgency !== "all") {
        base = base.filter(
          (f) => (f.agenceVoyage || "").trim().toLowerCase() === selectedSpecificAgency.trim().toLowerCase()
        );
      }
    } else if (agencyFilter === "direct") {
      base = base.filter((f) => !f.agenceVoyage || f.agenceVoyage.trim().length === 0);
    }

    if (statusFilter !== "all") {
      base = base.filter((f) => {
        const now = new Date();
        const due = f.dueDate ? new Date(f.dueDate) : null;
        const isProf = isProformaDocument(f);
        if (statusFilter === "proforma") return isProf;
        if (statusFilter === "retard") return !isProf && f.statut === "emise" && !!due && now > due;
        if (statusFilter === "emise") return !isProf && f.statut === "emise" && (!due || now <= due);
        if (statusFilter === "payee") return !isProf && f.statut === "payee";
        return f.statut === statusFilter;
      });
    }

    // Cloisonnement DirCom harmonisé selon config.policies.dircomScope (ADR-001)
    if (restrictDircomToOwn) {
      base = base.filter((f) => {
        const isAuthor = (f.createdBy || "").toLowerCase() === userEmail;
        const isMyRes = f.reservationId ? myReservationIds.has(f.reservationId) : false;
        return isAuthor || isMyRes;
      });
    }

    return base.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [factures, q, clientIdParam, clients, statusFilter, sourceFilter, agencyFilter, selectedSpecificAgency, restrictDircomToOwn, userEmail, myReservationIds]);

  const selected = list.find((f) => f.id === selectedId) || list[0] || null;

  const paiementsByFactureId = useMemo(() => {
    const map = new Map<string, Paiement[]>();
    for (const p of allPaiements || []) {
      const bucket = map.get(p.factureId);
      if (bucket) bucket.push(p);
      else map.set(p.factureId, [p]);
    }
    return map;
  }, [allPaiements]);

  const selectedFacturePaiements = useMemo(
    () => (selected ? paiementsByFactureId.get(selected.id) || [] : []),
    [selected, paiementsByFactureId]
  );

  const selectedPaymentSummary = useMemo(
    () =>
      selected
        ? computeFacturePaymentSummary(selected, selectedFacturePaiements)
        : null,
    [selected, selectedFacturePaiements]
  );

  // État modale Encaissement / Remboursement (E13)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState<{
    type: TypePaiement;
    montant: string;
    modePaiement: string;
    dateYMD: string;
    reference: string;
    note: string;
  }>({
    type: "reglement",
    montant: "",
    modePaiement: "especes",
    dateYMD: toHotelYMD(new Date()),
    reference: "",
    note: "",
  });

  function openPaymentModal(target: Facture) {
    const summary = computeFacturePaymentSummary(
      target,
      paiementsByFactureId.get(target.id) || []
    );
    const defaultType: TypePaiement =
      target.statut === "annulee"
        ? "remboursement"
        : isProformaDocument(target)
          ? "acompte"
          : summary.resteAPayer > 0
            ? "reglement"
            : "remboursement";
    const defaultAmount =
      defaultType === "remboursement"
        ? summary.netEncaisse
        : summary.resteAPayer > 0
          ? summary.resteAPayer
          : target.totalTTC;

    setPaymentForm({
      type: defaultType,
      montant: defaultAmount > 0 ? String(defaultAmount) : "",
      modePaiement: target.modePaiement || "especes",
      dateYMD: toHotelYMD(new Date()),
      reference: "",
      note: "",
    });
    setPaymentModalOpen(true);
  }

  async function handleSubmitPaiement() {
    if (!selected) return;
    const numericAmount = Number(paymentForm.montant);
    try {
      const res = await recordPaiement.mutateAsync({
        factureId: selected.id,
        factureNumero: selected.numero,
        reservationId: selected.reservationId,
        clientId: selected.clientId,
        clientNom: selected.clientNom,
        type: paymentForm.type,
        montant: numericAmount,
        modePaiement: paymentForm.modePaiement,
        datePaiement: paymentForm.dateYMD,
        reference: paymentForm.reference.trim() || undefined,
        note: paymentForm.note.trim() || undefined,
      });
      setPaymentModalOpen(false);
      showToast({
        severity: "success",
        title:
          paymentForm.type === "remboursement"
            ? "Remboursement enregistré"
            : "Encaissement enregistré",
        description: `${numericAmount.toLocaleString("fr-FR")} Ar · Net encaissé : ${res.montantPaye.toLocaleString("fr-FR")} Ar.`,
      });
    } catch (err: any) {
      showToast({
        severity: "error",
        title: "Erreur de règlement",
        description: err?.message || "Impossible d'enregistrer ce mouvement.",
      });
    }
  }

  useEffect(() => {
    const fromParam = searchParams.get("factureId");
    if (fromParam) {
      setSelectedId(fromParam);
    }
  }, [searchParams]);

  // Agences connues dans le système
  const knownAgencies = useMemo(() => {
    const set = new Set<string>();
    (clients || []).forEach(c => {
      if (c.agenceVoyage?.trim()) set.add(c.agenceVoyage.trim());
    });
    (factures || []).forEach(f => {
      if (f.agenceVoyage?.trim()) set.add(f.agenceVoyage.trim());
    });
    return Array.from(set);
  }, [clients, factures]);

  // Calculs KPIs
  const kpis = useMemo(() => {
    let all = factures || [];
    if (restrictDircomToOwn) {
      all = all.filter((f) => {
        const isAuthor = (f.createdBy || "").toLowerCase() === userEmail;
        const isMyRes = f.reservationId ? myReservationIds.has(f.reservationId) : false;
        return isAuthor || isMyRes;
      });
    }
    const officialFactures = all.filter((f) => !isProformaDocument(f));

    // Détecter les réservations qui possèdent déjà une facture définitive active
    const resWithOfficialInvoice = new Set(
      officialFactures
        .filter((f) => f.statut !== "annulee" && f.reservationId)
        .map((f) => f.reservationId)
    );

    // Les proformas en cours sont strictement celles non annulées ET non encore converties/remplacées par une facture définitive
    const proformas = all.filter(
      (f) =>
        isProformaDocument(f) &&
        f.statut !== "annulee" &&
        (!f.reservationId || !resWithOfficialInvoice.has(f.reservationId))
    );

    const totalFacture = officialFactures.filter((f) => f.statut !== "annulee").reduce((s, f) => s + f.totalTTC, 0);
    const payees = officialFactures.filter((f) => f.statut === "payee");

    // Trésorerie perçue : journal paiements prioritaire + fallback legacy ADR-003
    const scopedFactureIds = new Set(all.map((f) => f.id));
    const scopedPaiements = (allPaiements || []).filter((p) =>
      scopedFactureIds.has(p.factureId)
    );
    const totalPaye = computeTreasuryFlowsForPeriod(
      all,
      scopedPaiements
    ).tresorerieNette;

    const now = new Date();
    // Créances restantes réelles via le journal paiements (ou accompte legacy)
    const enRetardList = officialFactures.filter((f) => f.statut === "emise" && !!f.dueDate && now > new Date(f.dueDate));
    const totalRetard = enRetardList.reduce(
      (s, f) => s + computeFacturePaymentSummary(f, paiementsByFactureId.get(f.id) || []).resteAPayer,
      0
    );
    const enAttenteList = officialFactures.filter((f) => f.statut === "emise" && (!f.dueDate || now <= new Date(f.dueDate)));
    const totalEnAttente = enAttenteList.reduce(
      (s, f) => s + computeFacturePaymentSummary(f, paiementsByFactureId.get(f.id) || []).resteAPayer,
      0
    );
    const totalRemises = officialFactures.reduce((s, f) => s + (f.remiseMontant || 0), 0);
    const totalProformas = proformas.reduce((s, f) => s + f.totalTTC, 0);

    return {
      totalFacture,
      totalPaye,
      totalEnAttente,
      totalRetard,
      totalRemises,
      countPaye: payees.length,
      countTotal: officialFactures.length,
      totalProformas,
      countProformas: proformas.length,
      proformasItems: proformas,
    };
  }, [factures, allPaiements, paiementsByFactureId, restrictDircomToOwn, userEmail, myReservationIds]);

  // Détail des proformas par Agence & Client pour clarté totale et dé-lumping
  const proformasBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; total: number; clientNoms: string[] }>();
    (kpis.proformasItems || []).forEach((p: Facture) => {
      const key = p.agenceVoyage?.trim() || "Clients Directs";
      const curr = map.get(key) || { count: 0, total: 0, clientNoms: [] };
      curr.count += 1;
      curr.total += p.totalTTC;
      if (p.clientNom && !curr.clientNoms.includes(p.clientNom)) {
        curr.clientNoms.push(p.clientNom);
      }
      map.set(key, curr);
    });
    return Array.from(map.entries()).map(([agency, val]) => ({ agency, ...val }));
  }, [kpis.proformasItems]);

  // Groupement par agence / dossier pour la vue organisée
  const groupedByAgency = useMemo(() => {
    const map = new Map<
      string,
      {
        agencyName: string;
        isDirect: boolean;
        documents: Facture[];
        officialCount: number;
        officialTotal: number;
        proformaCount: number;
        proformaTotal: number;
      }
    >();

    list.forEach((f) => {
      const isDirect = !f.agenceVoyage || f.agenceVoyage.trim().length === 0;
      const agencyName = isDirect ? "Clients Directs (Sans Agence)" : f.agenceVoyage!.trim();
      const isProf = isProformaDocument(f);

      const curr = map.get(agencyName) || {
        agencyName,
        isDirect,
        documents: [],
        officialCount: 0,
        officialTotal: 0,
        proformaCount: 0,
        proformaTotal: 0,
      };

      curr.documents.push(f);
      if (isProf) {
        curr.proformaCount += 1;
        curr.proformaTotal += f.totalTTC;
      } else {
        curr.officialCount += 1;
        if (f.statut !== "annulee") {
          curr.officialTotal += f.totalTTC;
        }
      }
      map.set(agencyName, curr);
    });

    // Trier : les agences partenaires d'abord par nom, puis les clients directs à la fin
    return Array.from(map.values()).sort((a, b) => {
      if (a.isDirect && !b.isDirect) return 1;
      if (!a.isDirect && b.isDirect) return -1;
      return a.agencyName.localeCompare(b.agencyName);
    });
  }, [list]);

  // Calculs dynamiques du formulaire
  const formCalculations = useMemo(() => {
    const rawSubTotal = formLignes.reduce((sum, l) => sum + (Number(l.qte || 0) * Number(l.pu || 0)), 0);
    const remisePct = Math.min(10, Math.max(0, Number(formMeta.remisePourcentage || 0)));
    const remiseMontant = remisePct > 0 ? Math.round((rawSubTotal * remisePct) / 100) : 0;
    const netTotal = rawSubTotal - remiseMontant;
    const accompte = Math.max(0, Number(formMeta.accompte || 0));
    const resteAPayer = Math.max(0, netTotal - accompte);
    return {
      rawSubTotal,
      remisePct,
      remiseMontant,
      netTotal,
      accompte,
      resteAPayer,
    };
  }, [formLignes, formMeta.remisePourcentage, formMeta.accompte]);

  // Ouvrir modal de création
  function openCreateModal() {
    setIsEditing(false);
    setEditingFactureId(null);
    setModalError(null);
    setFormClient({
      clientId: "",
      clientNom: "",
      clientTelephone: "",
      clientEmail: "",
      clientAdresse: "",
      agenceVoyage: "",
    });
    setFormMeta({
      typeDocument: "facture",
      source: "Hebergement",
      modePaiement: "especes",
      statut: "emise",
      date: format(new Date(), "yyyy-MM-dd"),
      dueDate: format(new Date(Date.now() + 15 * 86400000), "yyyy-MM-dd"),
      datePaiement: "",
      remisePourcentage: 0,
      accompte: 0,
      methodePaiementAccompte: "especes",
      notes: "",
    });
    setFormLignes([
      { description: "Nuitée Standard", qte: 1, pu: 120000 },
    ]);
    setModalOpen(true);
  }

  // Ouvrir modal d'édition
  function openEditModal(f: Facture) {
    if (!canModifyInvoice) {
      showToast({
        severity: "warning",
        title: "Modification restreinte",
        description: "Seuls la Direction et l'Administrateur peuvent modifier une facture existante.",
      });
      return;
    }
    setIsEditing(true);
    setEditingFactureId(f.id);
    setModalError(null);
    const cli = (clients || []).find(c => c.id === f.clientId || c.nom === f.clientNom);
    setFormClient({
      clientId: f.clientId || cli?.id || "",
      clientNom: f.clientNom || "",
      clientTelephone: f.clientTelephone || cli?.telephone || "",
      clientEmail: f.clientEmail || cli?.email || "",
      clientAdresse: f.clientAdresse || cli?.adresse || "",
      agenceVoyage: f.agenceVoyage || cli?.agenceVoyage || "",
    });
    setFormMeta({
      typeDocument: f.typeDocument || "facture",
      source: f.source || "Hebergement",
      modePaiement: f.modePaiement || "especes",
      statut: f.statut || "emise",
      date: parseSafeDateToYMD(f.date, format(new Date(), "yyyy-MM-dd")),
      dueDate: parseSafeDateToYMD(f.dueDate, ""),
      datePaiement: parseSafeDateToYMD(f.datePaiement, ""),
      remisePourcentage: Number(f.remisePourcentage || 0),
      accompte: Number((f as any).accompte || 0),
      methodePaiementAccompte: (f as any).methodePaiementAccompte || "especes",
      notes: f.notes || "",
    });
    setFormLignes(
      f.lignes && f.lignes.length > 0
        ? f.lignes.map((l) => ({ ...l }))
        : [{ description: "Prestation", qte: 1, pu: Number(f.totalTTC || 0) }]
    );
    setModalOpen(true);
  }

  // Sauvegarde Facture
  function saveFacture() {
    setModalError(null);
    if (isEditing && !canModifyInvoice) {
      setModalError("Action réservée : Seuls la Direction et l'Administrateur peuvent modifier une facture existante.");
      return;
    }
    if (!formClient.clientNom.trim()) {
      setModalError("Veuillez renseigner le nom du client.");
      return;
    }
    if (formLignes.length === 0) {
      setModalError("Veuillez ajouter au moins une ligne de prestation.");
      return;
    }
    if (formLignes.some((l) => !String(l.description || "").trim())) {
      setModalError("Chaque ligne de prestation doit avoir une description.");
      return;
    }

    const safeDate = toSafeIsoDate(formMeta.date, new Date().toISOString())!;
    const safeDueDate = toSafeIsoDate(formMeta.dueDate, "") ?? "";
    const safeDatePaiement =
      formMeta.statut === "payee"
        ? toSafeIsoDate(formMeta.datePaiement, new Date().toISOString())!
        : "";

    const sanitizedLignes = formLignes.map((l) => ({
      ...l,
      description: String(l.description || "").trim(),
      qte: Math.max(1, Number(l.qte) || 1),
      pu: Math.max(0, Number(l.pu) || 0),
      noteSpeciale: l.noteSpeciale ? String(l.noteSpeciale).trim() : "",
    }));

    const payload: any = {
      typeDocument: formMeta.typeDocument || "facture",
      clientId: formClient.clientId || "",
      clientNom: formClient.clientNom.trim(),
      clientTelephone: formClient.clientTelephone.trim(),
      clientEmail: formClient.clientEmail.trim(),
      clientAdresse: formClient.clientAdresse.trim(),
      agenceVoyage: formClient.agenceVoyage.trim(),
      source: formMeta.source,
      modePaiement: formMeta.modePaiement,
      statut: formMeta.statut,
      date: safeDate,
      dueDate: safeDueDate,
      datePaiement: safeDatePaiement,
      lignes: sanitizedLignes,
      sousTotal: formCalculations.rawSubTotal,
      remisePourcentage: formCalculations.remisePct,
      remiseMontant: formCalculations.remiseMontant,
      totalTTC: formCalculations.netTotal,
      accompte: Math.max(0, Number(formMeta.accompte) || 0),
      methodePaiementAccompte: formMeta.methodePaiementAccompte || "especes",
      notes: formMeta.notes.trim(),
    };

    if (isEditing && editingFactureId) {
      const existingFacture = (factures || []).find(x => x.id === editingFactureId);
      if (existingFacture?.reservationId && tenantId) {
        updateTenantDoc(tenantId, "reservations", existingFacture.reservationId, {
          accompte: payload.accompte,
          methodePaiementAccompte: payload.methodePaiementAccompte,
        }).catch(err => console.warn("Could not sync reservation deposit:", err));
      }
      updateFacture.mutate({ id: editingFactureId, ...payload }, {
        onSuccess: () => {
          setModalOpen(false);
          setModalError(null);
          // Si le filtre actif masquerait la facture modifiée, repasser sur "Tous" pour qu'elle reste visible
          if (statusFilter !== "all") {
            const isProf = payload.typeDocument === "proforma" || payload.typeDocument === "devis";
            const wouldHide =
              (statusFilter === "proforma" && !isProf) ||
              (statusFilter === "payee" && (isProf || payload.statut !== "payee")) ||
              (statusFilter === "annulee" && payload.statut !== "annulee") ||
              (statusFilter === "emise" && (isProf || payload.statut !== "emise")) ||
              statusFilter === "a_facturer";
            if (wouldHide) setStatusFilter("all");
          }
          setSelectedId(editingFactureId);
          showToast({
            severity: "success",
            title: "Facture modifiée et enregistrée",
            description: `${existingFacture?.numero || "Document"} · Net : ${formCalculations.netTotal.toLocaleString("fr-FR")} Ar`,
          });
        },
        onError: (err: any) => {
          console.error("Erreur lors de la modification de la facture:", err);
          const msg =
            err?.code === "permission-denied"
              ? "Accès refusé par le serveur. Vérifiez votre connexion ou vos droits d'accès."
              : err?.message || "Impossible d'enregistrer les modifications. Veuillez réessayer.";
          setModalError(msg);
        },
      });
    } else {
      create.mutate(payload, {
        onSuccess: (f) => {
          setModalOpen(false);
          setModalError(null);
          if (statusFilter === "a_facturer") {
            setStatusFilter("all");
          }
          setSelectedId(f.id);
          showToast({
            severity: "success",
            title: "Nouveau document créé",
            description: `${f.numero} · Net : ${formCalculations.netTotal.toLocaleString("fr-FR")} Ar`,
          });
        },
        onError: (err: any) => {
          console.error("Erreur lors de la création de la facture:", err);
          setModalError(err?.message || "Impossible de créer la facture. Veuillez réessayer.");
        },
      });
    }
  }

  // Sauvegarde rapide du NIF / STAT établissement
  async function saveTenantSettings() {
    if (!tenantId) return;
    if (!canModifyInvoice) {
      showToast({
        severity: "warning",
        title: "Accès restreint",
        description: "Seuls la Direction et l'Administrateur peuvent modifier la configuration fiscale.",
      });
      return;
    }
    try {
      const updateData = {
        nom: tenantForm.nom.trim() || tenantFiscalConfig.nom,
        nif: tenantForm.nif.trim() || "À fournir par le client",
        stat: tenantForm.stat.trim() || "À fournir par le client",
        rcs: tenantForm.rcs.trim(),
        adresse: tenantForm.adresse.trim(),
        rib: tenantForm.rib.trim(),
        nomCompte: tenantForm.nomCompte.trim(),
        mvola: tenantForm.mvola.trim(),
        nomCompteMvola: tenantForm.nomCompteMvola.trim(),
        ordreReglement: tenantForm.ordreReglement || "mvola_first",
        conditionsReglementNotes: tenantForm.conditionsReglementNotes.trim(),
        cachetSignatureUrl: tenantForm.cachetSignatureUrl.trim(),
        telephone: tenantForm.telephone.trim(),
        email: tenantForm.email.trim(),
      };

      await updateDoc(doc(db, `tenants/${tenantId}/publicConfig/main`), updateData);
      await setDoc(doc(db, `tenants/${tenantId}/config/main`), updateData, { merge: true });
      await refreshConfig();
      setSettingsOpen(false);
      showToast({
        severity: "success",
        title: "Établissement mis à jour",
        description: "Coordonnées fiscales et modalités de règlement enregistrées.",
      });
    } catch (err: any) {
      console.error("Erreur mise à jour établissement:", err);
      showToast({
        severity: "error",
        title: "Erreur d'enregistrement",
        description: err?.message || "Impossible de mettre à jour l'établissement.",
      });
    }
  }

  // Impression de la facture sélectionnée
  function handlePrintSelected(asProforma = false) {
    if (!selected) return;
    const clientObj = (clients || []).find(c => c.id === selected.clientId || c.nom === selected.clientNom);
    const configForPrint = { 
      ...tenantFiscalConfig, 
      cachetSignatureUrl: includeSignature ? tenantFiscalConfig.cachetSignatureUrl : undefined 
    };
    printFacturePro(selected, configForPrint, clientObj, asProforma);
  }

  // Export CSV global
  function handleExportCSV() {
    const exportData = (list || []).map(f => {
      const isProf = isProformaDocument(f);
      return {
        'Numéro': f.numero,
        'Type Document': isProf ? (f.typeDocument === 'devis' ? 'Devis' : 'Facture Proforma') : 'Facture Définitive',
        'Portée Comptable': isProf ? 'Hors CA (Devis/Proforma)' : 'Comptabilisé (Officiel)',
        'Date': new Date(f.date).toLocaleDateString('fr-FR'),
        'Client': f.clientNom,
        'Agence': f.agenceVoyage || 'Direct',
        'Téléphone': f.clientTelephone || '',
        'Source': f.source,
        'Mode Règlement': getPaymentLabel(f.modePaiement),
        'Sous-Total (Ar)': (f.sousTotal || f.totalTTC).toLocaleString('fr-FR'),
        'Remise (%)': f.remisePourcentage ? `${f.remisePourcentage}%` : '0%',
        'Total Net (Ar)': f.totalTTC.toLocaleString('fr-FR'),
        'Acompte Versé (Ar)': (f.accompte || 0).toLocaleString('fr-FR'),
        'Reste à Payer (Ar)': Math.max(0, f.totalTTC - Number(f.accompte || 0)).toLocaleString('fr-FR'),
        'Statut': f.statut === 'payee' ? 'Payée' : f.statut === 'annulee' ? 'Annulée' : isProf ? 'En cours (Proforma)' : 'Envoyée',
      };
    });
    const filename = isDircom ? 'mes_factures_reshpro' : 'factures_reshpro';
    exportToCSV(exportData, filename);
  }

  // Export PDF liste
  function handleExportListPDF() {
    const exportData = (list || []).map(f => {
      const isProf = isProformaDocument(f);
      return {
        'Numéro': f.numero,
        'Type': isProf ? (f.typeDocument === 'devis' ? 'Devis' : 'Proforma') : 'Facture',
        'Date': new Date(f.date).toLocaleDateString('fr-FR'),
        'Client': f.clientNom + (f.agenceVoyage ? ` (${f.agenceVoyage})` : ''),
        'Source': f.source,
        'Mode': getPaymentLabel(f.modePaiement),
        'Montant Net': `${f.totalTTC.toLocaleString('fr-FR')} Ar`,
        'Statut': f.statut === 'payee' ? 'Payée' : f.statut === 'annulee' ? 'Annulée' : isProf ? 'Proforma' : 'Envoyée',
      };
    });
    const title = isDircom ? 'Mes Factures & Devis (Dossiers Commerciaux)' : 'État Récapitulatif des Factures';
    const filename = isDircom ? 'mes_factures_commerciales' : 'factures_liste';
    exportToPDF(title, exportData, filename, tenantFiscalConfig.nom);
  }

  // Rapports graphiques
  const restoResa = useMemo(() => {
    const now = new Date();
    const days = eachDayOfInterval({ start: subDays(now, 6), end: now });
    return days.map((d) => {
      const dayStart = new Date(d);
      dayStart.setHours(0, 0, 0, 0);
      const count = (restoAll || []).filter((r) => {
        const rd = new Date(r.dateDebut);
        rd.setHours(0, 0, 0, 0);
        return r.statut !== "annulee" && rd.getTime() === dayStart.getTime();
      }).length;
      const name = format(d, "EEEEE", { locale: fr }).toUpperCase();
      return { name, reservations: count };
    });
  }, [restoAll]);

  const occData = useMemo(() => {
    const now = new Date();
    const mStart = startOfMonth(now);
    const mEnd = endOfMonth(now);
    const totalDays = eachDayOfInterval({ start: mStart, end: mEnd }).length;
    const allRooms = chambresData || [];
    const counts: Record<string, number> = Object.fromEntries(
      allRooms.map((ch) => [ch.id, 0]),
    );
    (hebergementAll || [])
      .filter((r) => r.statut !== "annulee" && r.statut !== "no_show")
      .forEach((r) => {
        const roomIds = r.chambreIds && r.chambreIds.length > 0 ? r.chambreIds : (r.chambreId ? [r.chambreId] : []);
        if (roomIds.length === 0) return;
        const s = new Date(r.dateDebut);
        const e = new Date(r.dateFin ?? r.dateDebut);
        const start = s < mStart ? mStart : s;
        const end = e > mEnd ? mEnd : e;
        if (end <= start) return;
        const days = eachDayOfInterval({ start, end });
        roomIds.forEach((rid) => {
          if (rid in counts) {
            counts[rid] = (counts[rid] || 0) + days.length;
          }
        });
      });
    return allRooms.map((ch) => ({
      name: `${ch.numero}`,
      taux: totalDays ? Math.round(((counts[ch.id] || 0) / totalDays) * 100) : 0,
    }));
  }, [hebergementAll, chambresData]);

  const ca = useMemo(() => {
    const flows = computeTreasuryFlowsForPeriod(factures, allPaiements);
    return [
      { name: "Hébergement", revenus: flows.parSource.Hebergement },
      { name: "Restaurant", revenus: flows.parSource.Restaurant },
      { name: "Événements", revenus: flows.parSource.Evenement },
    ];
  }, [factures, allPaiements]);

  // Suivi Financier Global : Entrées vs Sorties (avec RH si actif)
  const cashflowSummary = useMemo(() => {
    const totalEntrees = kpis.totalPaye;

    // Masse salariale nette du mois
    const salairesPayes = bulletinsRH
      .filter((b) => b.statut === "paye")
      .reduce((acc, b) => acc + (b.salaireNet || 0), 0);
    const salairesTotalMois = bulletinsRH.reduce((acc, b) => acc + (b.salaireNet || 0), 0);

    // Avances décaissées
    const avancesPayees = avancesRH
      .filter((a) => a.statut === "approuve")
      .reduce((acc, a) => acc + (a.montant || 0), 0);

    // Charges patronales / cotisations
    const cotisationsTotales = bulletinsRH.reduce(
      (acc, b) => acc + (b.totalCotisationsSalariales || 0) + (b.irsa || 0),
      0
    );

    // Achats stock
    const valeurStock = (stockProduits || []).reduce(
      (acc, p) => acc + (p.stock || 0) * (p.prixUnitaire || 0),
      0
    );

    const totalSortiesRH = isRHActive ? salairesPayes + avancesPayees : 0;
    const totalSortiesGlobal = totalSortiesRH;
    const soldeNetExploitation = totalEntrees - totalSortiesGlobal;

    return {
      totalEntrees,
      salairesPayes,
      salairesTotalMois,
      avancesPayees,
      cotisationsTotales,
      valeurStock,
      totalSortiesRH,
      totalSortiesGlobal,
      soldeNetExploitation,
    };
  }, [kpis, bulletinsRH, avancesRH, stockProduits, isRHActive]);

  const cashflowChartData = useMemo(() => {
    return [
      {
        name: "Hébergement",
        montant: ca.find(c => c.name === "Hébergement")?.revenus || 0,
        type: "Entrée",
        fill: "#10b981",
      },
      {
        name: "Restaurant",
        montant: ca.find(c => c.name === "Restaurant")?.revenus || 0,
        type: "Entrée",
        fill: "#06b6d4",
      },
      {
        name: "Événements",
        montant: ca.find(c => c.name === "Événements")?.revenus || 0,
        type: "Entrée",
        fill: "#8b5cf6",
      },
      ...(isRHActive
        ? [
            {
              name: "Salaires RH",
              montant: cashflowSummary.salairesTotalMois,
              type: "Sortie",
              fill: "#f59e0b",
            },
            {
              name: "Acomptes RH",
              montant: cashflowSummary.avancesPayees,
              type: "Sortie",
              fill: "#ef4444",
            },
          ]
        : []),
    ];
  }, [ca, cashflowSummary, isRHActive]);

  return (
    <Box sx={{ pb: 6 }}>
      {/* HEADER SECTION */}
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ xs: "flex-start", sm: "center" }} spacing={2} mb={3}>
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5} flexWrap="wrap" rowGap={1}>
            <Typography variant="h4" fontWeight={800} color="#0f172a">
              {isDircom ? "Facturation Commerciale — Mes Dossiers" : "Facturation & Finances"}
            </Typography>
            <Chip 
              size="small" 
              icon={<FlightTakeoff fontSize="small" />} 
              label={`${knownAgencies.length} Agences partenaires`} 
              sx={{ bgcolor: "#e0e7ff", color: "#3730a3", fontWeight: 700 }} 
            />
            {isDircom ? (
              <Chip
                size="small"
                icon={<Lock fontSize="small" />}
                label="Espace Commercial : Réservations Personnelles"
                title="Vous avez accès uniquement aux devis et factures dont vous êtes à l'origine"
                sx={{ bgcolor: "#e0f2fe", color: "#0369a1", border: "1px solid #7dd3fc", fontWeight: 700 }}
              />
            ) : !canModifyInvoice && (
              <Chip
                size="small"
                icon={<Lock fontSize="small" />}
                label="Consultation & Encaissement"
                title="Modification et suppression réservées à la Direction et l'Admin"
                sx={{ bgcolor: "#f8fafc", color: "#475569", border: "1px solid #cbd5e1", fontWeight: 700 }}
              />
            )}
          </Stack>
          <Typography variant="body2" color="text.secondary" mt={0.5}>
            Établissement : <strong>{tenantFiscalConfig.nom}</strong> &nbsp;·&nbsp; NIF : <strong style={{ color: "#4f46e5" }}>{tenantFiscalConfig.nif}</strong> &nbsp;·&nbsp; STAT : <strong style={{ color: "#4f46e5" }}>{tenantFiscalConfig.stat}</strong>
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.5} flexWrap="wrap">
          {canModifyInvoice && (
            <Button
              variant="outlined"
              size="small"
              startIcon={<Settings />}
              onClick={() => setSettingsOpen(true)}
              sx={{ borderColor: "#cbd5e1", color: "#475569" }}
            >
              NIF / STAT Établissement
            </Button>
          )}
          {!isDircom && (
            <Button
              variant="outlined"
              size="small"
              startIcon={<FileDownload />}
              onClick={handleExportCSV}
            >
              Excel
            </Button>
          )}
          <Button
            variant="outlined"
            size="small"
            startIcon={<Print />}
            onClick={handleExportListPDF}
          >
            {isDircom ? "Mes Factures (PDF)" : "Liste PDF"}
          </Button>
          {!isDircom && (
            <Button
              variant="contained"
              size="small"
              startIcon={<Add />}
              onClick={openCreateModal}
              sx={{ bgcolor: "#4f46e5", "&:hover": { bgcolor: "#4338ca" }, px: 2, fontWeight: 700 }}
            >
              Nouvelle Facture
            </Button>
          )}
        </Stack>
      </Stack>

      {/* KPI METRICS */}
      <Grid container spacing={2} mb={3}>
        <Grid item xs={12} sm={6} md={2.4}>
          <Paper sx={{ p: 2, borderRadius: 3, border: "1px solid #e2e8f0", bgcolor: "#ffffff" }}>
            <Typography variant="caption" fontWeight={700} color="text.secondary" textTransform="uppercase">
              Total Facturé
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#0f172a" mt={0.5}>
              {kpis.totalFacture.toLocaleString('fr-FR')} <span style={{ fontSize: "0.8rem", color: "#64748b" }}>Ar</span>
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {kpis.countTotal} facture{kpis.countTotal > 1 ? "s" : ""} émise{kpis.countTotal > 1 ? "s" : ""}
            </Typography>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={2.4}>
          <Paper sx={{ p: 2, borderRadius: 3, border: "1px solid #bbf7d0", bgcolor: "#f0fdf4" }}>
            <Typography variant="caption" fontWeight={700} color="#166534" textTransform="uppercase">
              Total Encaissé
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#15803d" mt={0.5}>
              {kpis.totalPaye.toLocaleString('fr-FR')} <span style={{ fontSize: "0.8rem", color: "#166534" }}>Ar</span>
            </Typography>
            <Typography variant="caption" color="#166534" fontWeight={600}>
              ✓ {kpis.countPaye} facture{kpis.countPaye > 1 ? "s" : ""} soldée{kpis.countPaye > 1 ? "s" : ""}
            </Typography>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={2.4}>
          <Paper sx={{ p: 2, borderRadius: 3, border: "1px solid #fde68a", bgcolor: "#fffbeb" }}>
            <Typography variant="caption" fontWeight={700} color="#92400e" textTransform="uppercase">
              En Attente
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#b45309" mt={0.5}>
              {kpis.totalEnAttente.toLocaleString('fr-FR')} <span style={{ fontSize: "0.8rem", color: "#92400e" }}>Ar</span>
            </Typography>
            <Typography variant="caption" color="#92400e">
              Créances en cours
            </Typography>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={2.4}>
          <Paper sx={{ p: 2, borderRadius: 3, border: "1px solid #fecaca", bgcolor: "#fef2f2" }}>
            <Typography variant="caption" fontWeight={700} color="#991b1b" textTransform="uppercase">
              En Retard
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#b91c1c" mt={0.5}>
              {kpis.totalRetard.toLocaleString('fr-FR')} <span style={{ fontSize: "0.8rem", color: "#991b1b" }}>Ar</span>
            </Typography>
            <Typography variant="caption" color="#991b1b" fontWeight={600}>
              Échéance dépassée
            </Typography>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={2.4}>
          <Paper sx={{ p: 2, borderRadius: 3, border: "1px solid #e0e7ff", bgcolor: "#eef2ff" }}>
            <Typography variant="caption" fontWeight={700} color="#3730a3" textTransform="uppercase">
              Rabais & Remises
            </Typography>
            <Typography variant="h5" fontWeight={800} color="#4338ca" mt={0.5}>
              {kpis.totalRemises.toLocaleString('fr-FR')} <span style={{ fontSize: "0.8rem", color: "#3730a3" }}>Ar</span>
            </Typography>
            <Typography variant="caption" color="#4338ca">
              Gestes commerciaux (≤ 10%)
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* BANNIÈRE PROFORMAS / DEVIS EN COURS */}
      {kpis.countProformas > 0 && (
        <Box
          sx={{
            mb: 2.5,
            p: 2,
            borderRadius: 2.5,
            bgcolor: "#fffdf5",
            border: "1px solid #fed7aa",
            boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} mb={1}>
            <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
              <Chip label="Devis & Proformas en cours" size="small" sx={{ bgcolor: "#f59e0b", color: "#fff", fontWeight: 800 }} />
              <Typography variant="body2" fontWeight={700} color="#7c2d12">
                {kpis.countProformas} document(s) proforma en attente de confirmation — Total estimatif : <strong>{kpis.totalProformas.toLocaleString('fr-FR')} Ar</strong>
              </Typography>
              <Chip
                label="Strictement Hors Trésorerie & Hors CA"
                size="small"
                variant="outlined"
                sx={{ borderColor: "#fde68a", color: "#b45309", fontWeight: 700, fontSize: "0.68rem" }}
              />
            </Stack>
            <Button
              size="small"
              variant="outlined"
              onClick={() => {
                setStatusFilter(statusFilter === "proforma" ? "all" : "proforma");
                setSelectedSpecificAgency("all");
              }}
              sx={{ borderColor: "#f59e0b", color: "#b45309", fontWeight: 700, fontSize: "0.75rem", textTransform: "none" }}
            >
              {statusFilter === "proforma" ? "Afficher tous les documents" : "Filtrer les Proformas"}
            </Button>
          </Stack>

          {/* DÉTAIL PAR DOSSIER / AGENCE */}
          <Stack direction="row" spacing={0.8} flexWrap="wrap" useFlexGap alignItems="center">
            <Typography variant="caption" fontWeight={700} color="#9a3412" sx={{ mr: 0.5 }}>
              Répartition par partenaire :
            </Typography>
            {proformasBreakdown.map((item) => {
              const isSelectedGroup =
                statusFilter === "proforma" &&
                ((item.agency === "Clients Directs" && agencyFilter === "direct") ||
                  (item.agency !== "Clients Directs" && selectedSpecificAgency === item.agency));

              return (
                <Chip
                  key={item.agency}
                  size="small"
                  clickable
                  onClick={() => {
                    setStatusFilter("proforma");
                    if (item.agency === "Clients Directs") {
                      setAgencyFilter("direct");
                      setSelectedSpecificAgency("all");
                    } else {
                      setAgencyFilter("with_agency");
                      setSelectedSpecificAgency(item.agency);
                    }
                  }}
                  icon={item.agency === "Clients Directs" ? undefined : <FlightTakeoff sx={{ fontSize: 13 }} />}
                  label={`${item.agency} (${item.count} doc · ${item.total.toLocaleString('fr-FR')} Ar)`}
                  sx={{
                    bgcolor: isSelectedGroup ? "#ea580c" : "#ffedd5",
                    color: isSelectedGroup ? "#ffffff" : "#9a3412",
                    fontWeight: 700,
                    fontSize: "0.72rem",
                    transition: "all 0.15s ease",
                    "&:hover": { bgcolor: "#fdba74" },
                  }}
                />
              );
            })}
          </Stack>
        </Box>
      )}

      {/* BANNIÈRE RÉSERVATIONS SANS FACTURE */}
      {uninvoicedReservations.length > 0 && statusFilter !== "a_facturer" && (
        <Alert
          severity="warning"
          sx={{
            mb: 2.5,
            borderRadius: 2.5,
            bgcolor: "#fffbeb",
            border: "1px solid #fde68a",
            color: "#92400e",
            "& .MuiAlert-icon": { color: "#d97706" },
          }}
          action={
            <Button
              color="inherit"
              size="small"
              variant="outlined"
              onClick={() => {
                setStatusFilter("a_facturer");
                if (uninvoicedReservations[0]) setSelectedUninvoicedResId(uninvoicedReservations[0].id);
              }}
              sx={{
                fontWeight: 800,
                textTransform: "none",
                borderColor: "#d97706",
                color: "#b45309",
                bgcolor: "#fef3c7",
                "&:hover": { bgcolor: "#fde68a" },
              }}
            >
              Voir les {uninvoicedReservations.length} dossier(s) à facturer
            </Button>
          }
        >
          <strong>Attention : {uninvoicedReservations.length} réservation(s) sans facture définitive</strong> — Des clients séjournés ou confirmés ne sont pas encore monétisés (ex : {clients?.find(c => c.id === uninvoicedReservations[0]?.clientId)?.nom || (uninvoicedReservations[0] as any)?.clientNom || "Client"}).
        </Alert>
      )}

      <Grid container spacing={2.5}>
        {/* LEFT: INVOICE LIST */}
        <Grid item xs={12} lg={5.5}>
          <Paper sx={{ p: 2, borderRadius: 3, border: "1px solid #e2e8f0" }}>
            {/* TOOLBAR CONTROLS BAR: SEARCH & MODE TOGGLE */}
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
              <TextField
                size="small"
                placeholder="Rechercher par n°, client, agence, téléphone..."
                fullWidth
                value={q}
                onChange={(e) => setQ(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search fontSize="small" sx={{ color: "#64748b" }} />
                    </InputAdornment>
                  ),
                  endAdornment: q ? (
                    <InputAdornment position="end">
                      <IconButton size="small" onClick={() => setQ("")}>
                        <Close sx={{ fontSize: 16 }} />
                      </IconButton>
                    </InputAdornment>
                  ) : null,
                }}
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: 2,
                    bgcolor: "#f8fafc",
                  },
                }}
              />

              {/* TOGGLE VUE LISTE vs VUE DOSSIERS */}
              <ToggleButtonGroup
                size="small"
                value={listMode}
                exclusive
                onChange={(_, val) => {
                  if (val) setListMode(val);
                }}
                sx={{
                  height: 38,
                  bgcolor: "#f8fafc",
                  borderRadius: 2,
                  p: 0.3,
                  border: "1px solid #e2e8f0",
                }}
              >
                <ToggleButton
                  value="flat"
                  sx={{
                    px: 1.2,
                    py: 0.4,
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    textTransform: "none",
                    border: "none",
                    borderRadius: "6px !important",
                    "&.Mui-selected": { bgcolor: "#ffffff", color: "#4f46e5", boxShadow: "0 1px 3px rgba(0,0,0,0.1)" },
                  }}
                >
                  <ViewList sx={{ fontSize: 16, mr: 0.6 }} /> Liste
                </ToggleButton>
                <ToggleButton
                  value="by_agency"
                  sx={{
                    px: 1.2,
                    py: 0.4,
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    textTransform: "none",
                    border: "none",
                    borderRadius: "6px !important",
                    "&.Mui-selected": { bgcolor: "#ffffff", color: "#4f46e5", boxShadow: "0 1px 3px rgba(0,0,0,0.1)" },
                  }}
                >
                  <FolderSpecial sx={{ fontSize: 16, mr: 0.6 }} /> Dossiers
                </ToggleButton>
              </ToggleButtonGroup>
            </Stack>

            {/* SECTION 1: ÉTAT DU DOCUMENT AVEC ICÔNES ET BADGES */}
            <Box
              sx={{
                mb: 1.5,
                p: 1.2,
                borderRadius: 2,
                bgcolor: "#f8fafc",
                border: "1px solid #e2e8f0",
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 800,
                  color: "#64748b",
                  textTransform: "uppercase",
                  letterSpacing: 0.5,
                  mb: 0.8,
                  display: "block",
                  fontSize: "0.68rem",
                }}
              >
                État du Document
              </Typography>
              <Stack direction="row" spacing={0.6} sx={{ flexWrap: "wrap", gap: 0.6 }}>
                {/* TOUS */}
                <Chip
                  size="small"
                  icon={<Receipt sx={{ fontSize: "14px !important" }} />}
                  label={`Tous (${(factures || []).length})`}
                  onClick={() => setStatusFilter("all")}
                  variant={statusFilter === "all" ? "filled" : "outlined"}
                  color={statusFilter === "all" ? "primary" : "default"}
                  sx={{ fontWeight: 700, borderRadius: 1.5 }}
                />

                {/* À FACTURER */}
                <Chip
                  size="small"
                  icon={<WarningAmber sx={{ fontSize: "15px !important", color: statusFilter === "a_facturer" ? "#fff" : "#d97706" }} />}
                  label={`À facturer (${uninvoicedReservations.length})`}
                  onClick={() => {
                    setStatusFilter("a_facturer");
                    if (!selectedUninvoicedResId && uninvoicedReservations[0]) {
                      setSelectedUninvoicedResId(uninvoicedReservations[0].id);
                    }
                  }}
                  sx={{
                    fontWeight: 800,
                    borderRadius: 1.5,
                    bgcolor: statusFilter === "a_facturer" ? "#d97706" : "#fef3c7",
                    color: statusFilter === "a_facturer" ? "#ffffff" : "#92400e",
                    border: "1px solid #fde68a",
                    "&:hover": { bgcolor: "#fde68a" },
                  }}
                />

                {/* PROFORMAS */}
                <Chip
                  size="small"
                  icon={<Description sx={{ fontSize: "14px !important" }} />}
                  label={`Proformas (${kpis.countProformas})`}
                  onClick={() => setStatusFilter("proforma")}
                  sx={{
                    fontWeight: 700,
                    borderRadius: 1.5,
                    bgcolor: statusFilter === "proforma" ? "#f59e0b" : "#fffbeb",
                    color: statusFilter === "proforma" ? "#ffffff" : "#b45309",
                    border: "1px solid #fed7aa",
                    "&:hover": { bgcolor: "#fed7aa" },
                  }}
                />

                {/* EN COURS */}
                <Chip
                  size="small"
                  icon={<HourglassEmpty sx={{ fontSize: "14px !important" }} />}
                  label={`En cours (${(factures || []).filter(f => !isProformaDocument(f) && f.statut === "emise" && (!f.dueDate || new Date() <= new Date(f.dueDate))).length})`}
                  onClick={() => setStatusFilter("emise")}
                  variant={statusFilter === "emise" ? "filled" : "outlined"}
                  color={statusFilter === "emise" ? "info" : "default"}
                  sx={{ fontWeight: 700, borderRadius: 1.5 }}
                />

                {/* PAYÉE */}
                <Chip
                  size="small"
                  icon={<CheckCircle sx={{ fontSize: "14px !important" }} />}
                  label={`Payée (${kpis.countPaye})`}
                  onClick={() => setStatusFilter("payee")}
                  variant={statusFilter === "payee" ? "filled" : "outlined"}
                  color={statusFilter === "payee" ? "success" : "default"}
                  sx={{ fontWeight: 700, borderRadius: 1.5 }}
                />

                {/* EN RETARD */}
                <Chip
                  size="small"
                  icon={<ErrorOutline sx={{ fontSize: "14px !important" }} />}
                  label={`En retard (${(factures || []).filter(f => !isProformaDocument(f) && f.statut === "emise" && !!f.dueDate && new Date() > new Date(f.dueDate)).length})`}
                  onClick={() => setStatusFilter("retard")}
                  variant={statusFilter === "retard" ? "filled" : "outlined"}
                  color={statusFilter === "retard" ? "error" : "default"}
                  sx={{ fontWeight: 700, borderRadius: 1.5 }}
                />

                {/* ANNULÉE */}
                <Chip
                  size="small"
                  icon={<Cancel sx={{ fontSize: "14px !important" }} />}
                  label={`Annulée (${(factures || []).filter(f => f.statut === "annulee").length})`}
                  onClick={() => setStatusFilter("annulee")}
                  variant={statusFilter === "annulee" ? "filled" : "outlined"}
                  sx={{ fontWeight: 700, borderRadius: 1.5, color: "#64748b" }}
                />
              </Stack>
            </Box>

            {/* SECTION 2: SOURCES & CANAL PARTENAIRES */}
            <Grid container spacing={1} sx={{ mb: 1.5 }}>
              <Grid item xs={12} sm={6}>
                <Box
                  sx={{
                    p: 1.2,
                    borderRadius: 2,
                    bgcolor: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    height: "100%",
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 800,
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: 0.5,
                      mb: 0.8,
                      display: "block",
                      fontSize: "0.68rem",
                    }}
                  >
                    Source de Prestation
                  </Typography>
                  <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
                    <Chip
                      size="small"
                      label="Toutes"
                      onClick={() => setSourceFilter("all")}
                      color={sourceFilter === "all" ? "primary" : "default"}
                      variant={sourceFilter === "all" ? "filled" : "outlined"}
                      sx={{ fontWeight: 700, borderRadius: 1.5, fontSize: "0.72rem" }}
                    />
                    <Chip
                      size="small"
                      icon={<Hotel sx={{ fontSize: "13px !important" }} />}
                      label="Hébergement"
                      onClick={() => setSourceFilter("Hebergement")}
                      color={sourceFilter === "Hebergement" ? "primary" : "default"}
                      variant={sourceFilter === "Hebergement" ? "filled" : "outlined"}
                      sx={{ fontWeight: 700, borderRadius: 1.5, fontSize: "0.72rem" }}
                    />
                    <Chip
                      size="small"
                      icon={<Restaurant sx={{ fontSize: "13px !important" }} />}
                      label="Restaurant"
                      onClick={() => setSourceFilter("Restaurant")}
                      color={sourceFilter === "Restaurant" ? "primary" : "default"}
                      variant={sourceFilter === "Restaurant" ? "filled" : "outlined"}
                      sx={{ fontWeight: 700, borderRadius: 1.5, fontSize: "0.72rem" }}
                    />
                    <Chip
                      size="small"
                      icon={<EventIcon sx={{ fontSize: "13px !important" }} />}
                      label="Événement"
                      onClick={() => setSourceFilter("Evenement")}
                      color={sourceFilter === "Evenement" ? "primary" : "default"}
                      variant={sourceFilter === "Evenement" ? "filled" : "outlined"}
                      sx={{ fontWeight: 700, borderRadius: 1.5, fontSize: "0.72rem" }}
                    />
                  </Stack>
                </Box>
              </Grid>

              <Grid item xs={12} sm={6}>
                <Box
                  sx={{
                    p: 1.2,
                    borderRadius: 2,
                    bgcolor: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    height: "100%",
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 800,
                      color: "#64748b",
                      textTransform: "uppercase",
                      letterSpacing: 0.5,
                      mb: 0.8,
                      display: "block",
                      fontSize: "0.68rem",
                    }}
                  >
                    Canal Client
                  </Typography>
                  <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexWrap: "wrap", gap: 0.5 }}>
                    <Chip
                      size="small"
                      label="Tous"
                      onClick={() => {
                        setAgencyFilter("all");
                        setSelectedSpecificAgency("all");
                      }}
                      color={agencyFilter === "all" ? "secondary" : "default"}
                      variant={agencyFilter === "all" ? "filled" : "outlined"}
                      sx={{ fontWeight: 700, borderRadius: 1.5, fontSize: "0.72rem" }}
                    />
                    <Chip
                      size="small"
                      icon={<FlightTakeoff sx={{ fontSize: "13px !important" }} />}
                      label="Agences"
                      onClick={() => setAgencyFilter("with_agency")}
                      color={agencyFilter === "with_agency" ? "secondary" : "default"}
                      variant={agencyFilter === "with_agency" ? "filled" : "outlined"}
                      sx={{ fontWeight: 700, borderRadius: 1.5, fontSize: "0.72rem" }}
                    />
                    <Chip
                      size="small"
                      icon={<Person sx={{ fontSize: "13px !important" }} />}
                      label="Directs"
                      onClick={() => {
                        setAgencyFilter("direct");
                        setSelectedSpecificAgency("all");
                      }}
                      color={agencyFilter === "direct" ? "secondary" : "default"}
                      variant={agencyFilter === "direct" ? "filled" : "outlined"}
                      sx={{ fontWeight: 700, borderRadius: 1.5, fontSize: "0.72rem" }}
                    />
                    {agencyFilter === "with_agency" && knownAgencies.length > 0 && (
                      <Select
                        size="small"
                        value={selectedSpecificAgency}
                        onChange={(e) => setSelectedSpecificAgency(e.target.value)}
                        sx={{
                          height: 26,
                          fontSize: "0.72rem",
                          fontWeight: 700,
                          bgcolor: "#ffffff",
                          borderRadius: 1.5,
                          "& .MuiSelect-select": { py: 0.2, px: 0.8 },
                        }}
                      >
                        <MenuItem value="all" sx={{ fontSize: "0.75rem" }}>
                          Toutes ({knownAgencies.length})
                        </MenuItem>
                        {knownAgencies.map((agency) => (
                          <MenuItem key={agency} value={agency} sx={{ fontSize: "0.75rem" }}>
                            ✈️ {agency}
                          </MenuItem>
                        ))}
                      </Select>
                    )}
                  </Stack>
                </Box>
              </Grid>
            </Grid>

              <Divider sx={{ mb: 1.5 }} />

              {/* LIST */}
              <Box sx={{ maxHeight: "60vh", overflowY: "auto", pr: 0.5 }}>
                {list.length === 0 && (
                  <Box sx={{ textAlign: "center", py: 5, color: "text.secondary" }}>
                    <Receipt sx={{ fontSize: 40, opacity: 0.4, mb: 1 }} />
                    <Typography variant="body2">Aucune facture ne correspond à ces critères</Typography>
                  </Box>
                )}

                {listMode === "by_agency" ? (
                  <Box sx={{ display: "flex", flexDirection: "column", gap: 1.2 }}>
                    {groupedByAgency.map((grp) => {
                      const hasSelectedInGrp = grp.documents.some((d) => d.id === selectedId);
                      return (
                        <Accordion
                          key={grp.agencyName}
                          defaultExpanded={true}
                          disableGutters
                          elevation={0}
                          sx={{
                            border: "1px solid",
                            borderColor: hasSelectedInGrp ? "#818cf8" : "#e2e8f0",
                            borderRadius: "12px !important",
                            bgcolor: "#ffffff",
                            overflow: "hidden",
                            "&:before": { display: "none" },
                          }}
                        >
                          <AccordionSummary
                            expandIcon={<ExpandMore sx={{ fontSize: 18 }} />}
                            sx={{
                              bgcolor: grp.isDirect ? "#f8fafc" : "#f5f7ff",
                              py: 0.5,
                              px: 1.5,
                              minHeight: 44,
                              "& .MuiAccordionSummary-content": { my: 0.5, alignItems: "center", justifyContent: "space-between", pr: 1 },
                            }}
                          >
                            <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap">
                              {grp.isDirect ? (
                                <Person sx={{ fontSize: 18, color: "#64748b" }} />
                              ) : (
                                <FlightTakeoff sx={{ fontSize: 18, color: "#4f46e5" }} />
                              )}
                              <Typography fontWeight={800} fontSize="0.88rem" color={grp.isDirect ? "#334155" : "#1e1b4b"}>
                                {grp.agencyName}
                              </Typography>
                              <Chip
                                size="small"
                                label={`${grp.documents.length} dossier${grp.documents.length > 1 ? "s" : ""}`}
                                sx={{ height: 20, fontSize: "0.68rem", fontWeight: 700, bgcolor: grp.isDirect ? "#e2e8f0" : "#e0e7ff", color: grp.isDirect ? "#475569" : "#3730a3" }}
                              />
                            </Stack>

                            <Stack direction="row" spacing={0.8} alignItems="center" flexWrap="wrap">
                              {grp.proformaCount > 0 && (
                                <Chip
                                  size="small"
                                  label={`${grp.proformaCount} Proforma(s) : ${grp.proformaTotal.toLocaleString('fr-FR')} Ar`}
                                  sx={{ height: 20, fontSize: "0.65rem", fontWeight: 800, bgcolor: "#fef3c7", color: "#b45309", border: "1px solid #fde68a" }}
                                />
                              )}
                              {grp.officialCount > 0 && (
                                <Chip
                                  size="small"
                                  label={`${grp.officialCount} Facture(s) : ${grp.officialTotal.toLocaleString('fr-FR')} Ar`}
                                  sx={{ height: 20, fontSize: "0.65rem", fontWeight: 800, bgcolor: "#dbeafe", color: "#1e40af", border: "1px solid #bfdbfe" }}
                                />
                              )}
                            </Stack>
                          </AccordionSummary>

                          <AccordionDetails sx={{ p: 1, bgcolor: "#ffffff" }}>
                            <Stack spacing={0.8}>
                              {grp.documents.map((f) => {
                                const isSel = selected?.id === f.id;
                                const isProf = isProformaDocument(f);
                                return (
                                  <Box
                                    key={f.id}
                                    onClick={() => setSelectedId(f.id)}
                                    sx={{
                                      p: 1.2,
                                      borderRadius: 2,
                                      cursor: "pointer",
                                      border: "1px solid",
                                      borderColor: isSel ? "#4f46e5" : "#f1f5f9",
                                      bgcolor: isSel ? "#f8faff" : "#fafafa",
                                      transition: "all 0.15s ease",
                                      "&:hover": {
                                        borderColor: "#818cf8",
                                        bgcolor: "#fcfdff",
                                      },
                                    }}
                                  >
                                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                                      <Box>
                                        <Stack direction="row" alignItems="center" spacing={0.8}>
                                          <Typography fontWeight={800} fontSize="0.84rem" color="#0f172a">
                                            {f.numero}
                                          </Typography>
                                          <Chip
                                            size="small"
                                            label={isProf ? (f.typeDocument === "devis" ? "Devis" : "Proforma") : "Facture"}
                                            color={isProf ? "warning" : "primary"}
                                            variant={isProf ? "filled" : "outlined"}
                                            sx={{ height: 18, fontSize: "0.62rem", fontWeight: 800 }}
                                          />
                                          <Chip
                                            size="small"
                                            label={f.source}
                                            sx={{ height: 18, fontSize: "0.62rem", bgcolor: "#f1f5f9", color: "#64748b" }}
                                          />
                                        </Stack>
                                        <Typography fontWeight={700} fontSize="0.84rem" color="#1e293b" mt={0.3}>
                                          Client : {f.clientNom}
                                        </Typography>
                                        <Typography variant="caption" color="text.secondary">
                                          📅 {new Date(f.date).toLocaleDateString('fr-FR')} &nbsp;·&nbsp; 💳 {getPaymentLabel(f.modePaiement)}
                                        </Typography>
                                      </Box>

                                      <Box sx={{ textAlign: "right" }}>
                                        <Typography fontWeight={800} color={isProf ? "#b45309" : "#4f46e5"} fontSize="0.95rem">
                                          {f.totalTTC.toLocaleString('fr-FR')} Ar
                                        </Typography>
                                        <Box mt={0.4}>
                                          <StatutBadge f={f} />
                                        </Box>
                                      </Box>
                                    </Stack>
                                  </Box>
                                );
                              })}
                            </Stack>
                          </AccordionDetails>
                        </Accordion>
                      );
                    })}
                  </Box>
                ) : statusFilter === "a_facturer" ? (
                  uninvoicedReservations.length === 0 ? (
                    <Box textAlign="center" py={5}>
                      <CheckCircle sx={{ fontSize: 44, color: "#10b981", mb: 1 }} />
                      <Typography fontWeight={700} color="#0f172a">
                        Toutes les réservations sont facturées !
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Aucun dossier séjourné ou confirmé n'est en attente de facturation.
                      </Typography>
                    </Box>
                  ) : (
                    uninvoicedReservations.map((r) => {
                      const isSel = selectedUninvoicedRes?.id === r.id;
                      const cNom = clients?.find((c) => c.id === r.clientId)?.nom || (r as any).clientNom || "Client";
                      const dDeb = format(new Date(r.dateDebut), "dd/MM/yyyy");
                      const dFin = r.dateFin ? format(new Date(r.dateFin), "dd/MM/yyyy") : "-";

                      return (
                        <Paper
                          key={r.id}
                          onClick={() => setSelectedUninvoicedResId(r.id)}
                          elevation={isSel ? 2 : 0}
                          sx={{
                            p: 1.8,
                            mb: 1.2,
                            borderRadius: 2.5,
                            cursor: "pointer",
                            border: "1px solid",
                            borderColor: isSel ? "#f59e0b" : "#e2e8f0",
                            bgcolor: isSel ? "#fffdf5" : "#ffffff",
                            transition: "all 0.15s ease",
                            "&:hover": {
                              borderColor: "#d97706",
                              bgcolor: "#fffbeb",
                            },
                          }}
                        >
                          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                            <Box>
                              <Stack direction="row" alignItems="center" spacing={1}>
                                <Typography fontWeight={800} color="#0f172a" fontSize="0.95rem">
                                  {cNom}
                                </Typography>
                                <Chip
                                  size="small"
                                  icon={(r as any).hasActiveProforma ? <Description sx={{ fontSize: "13px !important" }} /> : <WarningAmber sx={{ fontSize: "13px !important" }} />}
                                  label={(r as any).hasActiveProforma ? "Proforma Active" : "Sans Facture"}
                                  sx={{
                                    height: 22,
                                    fontSize: "0.68rem",
                                    fontWeight: 800,
                                    bgcolor: (r as any).hasActiveProforma ? "#ffedd5" : "#fef3c7",
                                    color: (r as any).hasActiveProforma ? "#9a3412" : "#92400e",
                                    border: (r as any).hasActiveProforma ? "1px solid #fed7aa" : "1px solid #fde68a",
                                  }}
                                />
                              </Stack>
                              <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                                📅 {dDeb} → {dFin} · {r.nbPersonnes || 1} pers.
                              </Typography>
                              {(r as any).activeProforma && (
                                <Typography variant="caption" sx={{ color: "#c2410c", fontWeight: 700, display: "block" }}>
                                  Proforma : {(r as any).activeProforma.numero} ({(r as any).activeProforma.totalTTC?.toLocaleString('fr-FR')} Ar)
                                </Typography>
                              )}
                              {r.createdBy && (
                                <Typography variant="caption" color="text.secondary" display="block" sx={{ fontSize: "0.68rem" }}>
                                  Enregistré par : {r.createdBy}
                                </Typography>
                              )}
                            </Box>
                            <Box sx={{ textAlign: "right" }}>
                              <Button
                                size="small"
                                variant="contained"
                                color="warning"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  generateInvoiceMutation.mutate(
                                    { reservation: r, typeDocument: "facture" },
                                    {
                                      onSuccess: (newDoc: any) => {
                                        if (newDoc?.id) {
                                          setSelectedId(newDoc.id);
                                          setStatusFilter("all");
                                          showToast({
                                            severity: "success",
                                            title: "Facture officielle générée",
                                            description: `${newDoc.numero || "Facture"} créée avec succès.`,
                                          });
                                        }
                                      },
                                      onError: (err: any) => {
                                        console.error(err);
                                        showToast({
                                          severity: "error",
                                          title: "Erreur de génération",
                                          description: err?.message || "Erreur lors de la génération de la facture.",
                                        });
                                      },
                                    }
                                  );
                                }}
                                disabled={generateInvoiceMutation.isPending}
                                sx={{ textTransform: "none", fontWeight: 800, fontSize: "0.75rem", borderRadius: 1.5 }}
                              >
                                {(r as any).hasActiveProforma ? "Convertir en Facture" : "Facturer"}
                              </Button>
                            </Box>
                          </Stack>
                        </Paper>
                      );
                    })
                  )
                ) : (
                  list.map((f) => {
                    const isSel = selected?.id === f.id;
                    return (
                      <Paper
                        key={f.id}
                        onClick={() => setSelectedId(f.id)}
                        elevation={isSel ? 2 : 0}
                        sx={{
                          p: 1.8,
                          mb: 1.2,
                          borderRadius: 2.5,
                          cursor: "pointer",
                          border: "1px solid",
                          borderColor: isSel ? "#4f46e5" : "#e2e8f0",
                          bgcolor: isSel ? "#f8faff" : "#ffffff",
                          transition: "all 0.15s ease",
                          "&:hover": {
                            borderColor: "#818cf8",
                            bgcolor: "#fcfdff",
                          },
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                          <Box>
                            <Stack direction="row" alignItems="center" spacing={1}>
                              <Typography fontWeight={800} color="#0f172a" fontSize="0.95rem">
                                {f.numero}
                              </Typography>
                              <Chip size="small" label={f.source} variant="outlined" sx={{ fontSize: "0.68rem", height: 20 }} />
                              {f.typeDocument && f.typeDocument !== "facture" && (
                                <Chip
                                  size="small"
                                  label={f.typeDocument === "proforma" ? "Proforma" : "Devis"}
                                  color={f.typeDocument === "proforma" ? "info" : "secondary"}
                                  sx={{ fontSize: "0.65rem", height: 20, fontWeight: 800 }}
                                />
                              )}
                            </Stack>

                            <Typography fontWeight={700} color="#1e293b" fontSize="0.9rem" mt={0.4}>
                              {f.clientNom}
                            </Typography>

                            {f.agenceVoyage && (
                              <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, bgcolor: "#eef2ff", px: 1, py: 0.2, borderRadius: 1, mt: 0.5 }}>
                                <FlightTakeoff sx={{ fontSize: 13, color: "#4338ca" }} />
                                <Typography variant="caption" fontWeight={700} color="#4338ca">
                                  {f.agenceVoyage}
                                </Typography>
                              </Box>
                            )}

                            <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                              📅 {new Date(f.date).toLocaleDateString('fr-FR')} &nbsp;·&nbsp; 💳 {getPaymentLabel(f.modePaiement)}
                            </Typography>
                          </Box>

                          <Box sx={{ textAlign: "right" }}>
                            <Typography fontWeight={800} color="#4f46e5" fontSize="1.05rem">
                              {f.totalTTC.toLocaleString('fr-FR')} Ar
                            </Typography>
                            {Number((f as any).accompte || 0) > 0 && (
                              <Chip
                                size="small"
                                label={`Acompte: ${Number((f as any).accompte).toLocaleString('fr-FR')} Ar`}
                                sx={{ height: 18, fontSize: "0.62rem", fontWeight: 700, bgcolor: "#dcfce7", color: "#166534", mt: 0.3 }}
                              />
                            )}
                            {f.remiseMontant && f.remiseMontant > 0 ? (
                              <Typography variant="caption" color="#059669" fontWeight={600} display="block">
                                Remise: -{f.remiseMontant.toLocaleString('fr-FR')} Ar ({f.remisePourcentage}%)
                              </Typography>
                            ) : null}
                            <Box mt={0.6}>
                              <StatutBadge f={f} />
                            </Box>
                          </Box>
                        </Stack>
                      </Paper>
                    );
                  })
                )}
              </Box>
            </Paper>
          </Grid>

          {/* RIGHT: LIVE INTERACTIVE INVOICE PREVIEW */}
          <Grid item xs={12} lg={6.5}>
            {statusFilter === "a_facturer" && selectedUninvoicedRes ? (
              <Paper sx={{ p: 3, borderRadius: 3, border: "1px solid #fed7aa", bgcolor: "#fffdfa", boxShadow: "0 4px 20px rgba(0,0,0,0.04)" }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2} flexWrap="wrap" gap={1}>
                  <Box>
                    <Stack direction="row" spacing={1} alignItems="center" mb={1}>
                      <Chip
                        icon={(selectedUninvoicedRes as any).hasActiveProforma ? <Description sx={{ fontSize: "14px !important" }} /> : <WarningAmber sx={{ fontSize: "14px !important" }} />}
                        label={(selectedUninvoicedRes as any).hasActiveProforma ? "Devis / Proforma émis (Prêt à convertir)" : "Dossier en attente de facturation"}
                        size="small"
                        sx={{
                          bgcolor: (selectedUninvoicedRes as any).hasActiveProforma ? "#f59e0b" : "#d97706",
                          color: "#fff",
                          fontWeight: 800,
                        }}
                      />
                      {(selectedUninvoicedRes as any).activeProforma && (
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() => {
                            setSelectedId((selectedUninvoicedRes as any).activeProforma.id);
                            setStatusFilter("proforma");
                          }}
                          sx={{ textTransform: "none", fontSize: "0.72rem", fontWeight: 700, borderColor: "#f59e0b", color: "#b45309" }}
                        >
                          Voir Proforma {(selectedUninvoicedRes as any).activeProforma.numero}
                        </Button>
                      )}
                    </Stack>
                    <Typography variant="h5" fontWeight={900} color="#0f172a">
                      {clients?.find((c) => c.id === selectedUninvoicedRes.clientId)?.nom || (selectedUninvoicedRes as any).clientNom || "Client"}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Réservation ID : {selectedUninvoicedRes.id} · Enregistrée par : {selectedUninvoicedRes.createdBy || "Staff"}
                    </Typography>
                  </Box>
                  <Button
                    variant="contained"
                    color="primary"
                    disabled={generateInvoiceMutation.isPending}
                    onClick={() => {
                      generateInvoiceMutation.mutate(
                        { reservation: selectedUninvoicedRes, typeDocument: "facture" },
                        {
                          onSuccess: (newDoc: any) => {
                            if (newDoc?.id) {
                              setSelectedId(newDoc.id);
                              setStatusFilter("all");
                              showToast({
                                severity: "success",
                                title: "Facture officielle générée",
                                description: `${newDoc.numero || "Facture"} prête à imprimer.`,
                              });
                            }
                          },
                          onError: (err: any) => {
                            console.error(err);
                            showToast({
                              severity: "error",
                              title: "Erreur de génération",
                              description: err?.message || "Erreur lors de la génération de la facture.",
                            });
                          },
                        }
                      );
                    }}
                    sx={{ fontWeight: 800, borderRadius: 2, px: 3, py: 1 }}
                  >
                    {generateInvoiceMutation.isPending
                      ? "Génération en cours..."
                      : (selectedUninvoicedRes as any).hasActiveProforma
                      ? "Convertir en Facture Officielle"
                      : "Générer la Facture Officielle"}
                  </Button>
                </Stack>

                <Divider sx={{ my: 2 }} />

                <Grid container spacing={2} sx={{ mb: 2 }}>
                  <Grid item xs={6}>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      Date d'arrivée :
                    </Typography>
                    <Typography variant="body2" fontWeight={800} color="#0f172a">
                      {format(new Date(selectedUninvoicedRes.dateDebut), "dd/MM/yyyy")}
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      Date de départ :
                    </Typography>
                    <Typography variant="body2" fontWeight={800} color="#0f172a">
                      {selectedUninvoicedRes.dateFin ? format(new Date(selectedUninvoicedRes.dateFin), "dd/MM/yyyy") : "-"}
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      Voyageurs :
                    </Typography>
                    <Typography variant="body2" fontWeight={800} color="#0f172a">
                      {selectedUninvoicedRes.nbPersonnes || 1} personne(s)
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      Statut réservation :
                    </Typography>
                    <Typography variant="body2" fontWeight={800} color="#15803d">
                      Confirmée
                    </Typography>
                  </Grid>
                </Grid>

                <Alert severity="info" sx={{ mt: 2, borderRadius: 2 }}>
                  Cliquez sur <strong>"Générer la Facture Officielle"</strong> pour créer le document comptable avec la numérotation séquentielle automatique (ex: OKA-2026-XXXX), le calcul des taxes et les coordonnées du client.
                </Alert>
              </Paper>
            ) : !selected ? (
              <Paper sx={{ p: 5, textAlign: "center", borderRadius: 3, border: "1px solid #e2e8f0" }}>
                <Receipt sx={{ fontSize: 48, color: "#94a3b8", mb: 1 }} />
                <Typography color="text.secondary">Sélectionnez une facture pour afficher son aperçu officiel</Typography>
              </Paper>
            ) : (
              <Paper sx={{ p: 3, borderRadius: 3, border: "1px solid #cbd5e1", bgcolor: "#ffffff", boxShadow: "0 4px 20px rgba(0,0,0,0.05)" }}>
                {/* TOOLBAR */}
                <Stack direction="row" justifyContent="space-between" alignItems="center" pb={2} mb={2.5} borderBottom="1px solid #f1f5f9" flexWrap="wrap" gap={1}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography variant="subtitle1" fontWeight={800} color="#0f172a">
                      Aperçu Document
                    </Typography>
                    <StatutBadge f={selected} />
                  </Stack>

                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
                    <FormControlLabel
                      control={
                        <Checkbox 
                          size="small" 
                          checked={includeSignature} 
                          onChange={(e) => setIncludeSignature(e.target.checked)} 
                        />
                      }
                      label={<Typography variant="caption" fontWeight={600}>Inclure signature</Typography>}
                      sx={{ mr: 1, color: "text.secondary" }}
                    />
                    {!isProformaDocument(selected) ? (
                      <Chip
                        size="small"
                        color="primary"
                        variant="outlined"
                        label="Facture Définitive (verrouillée)"
                        sx={{ fontWeight: 700, mr: 0.5 }}
                      />
                    ) : (
                    <Select
                      size="small"
                      disabled={!canModifyInvoice || updateFacture.isPending || validateProforma.isPending}
                      value={selected.typeDocument || "facture"}
                      onChange={(e) => {
                        if (!canModifyInvoice) return;
                        const newType = e.target.value as "facture" | "proforma" | "devis";
                        if (isProformaDocument(selected) && newType === "facture") {
                          if (
                            confirm(
                              `Convertir ${selected.numero} en Facture Définitive officielle ?\n\nUn numéro séquentiel officiel lui sera attribué.`
                            )
                          ) {
                            validateProforma.mutate(
                              { id: selected.id },
                              {
                                onSuccess: (res: any) => {
                                  showToast({
                                    severity: "success",
                                    title: "Facture définitive validée",
                                    description: `Numéro officiel attribué : ${res?.numero || selected.numero}`,
                                  });
                                },
                                onError: (err: any) => {
                                  showToast({
                                    severity: "error",
                                    title: "Échec de validation",
                                    description: err?.message || "Impossible de convertir le document.",
                                  });
                                },
                              }
                            );
                          }
                          return;
                        }
                        updateFacture.mutate(
                          { id: selected.id, typeDocument: newType },
                          {
                            onSuccess: () => {
                              showToast({
                                severity: "success",
                                title: "Type de document mis à jour",
                                description: `${selected.numero} enregistré en tant que ${newType === "devis" ? "Devis" : newType === "proforma" ? "Proforma" : "Facture"}.`,
                              });
                            },
                            onError: (err: any) => {
                              showToast({
                                severity: "error",
                                title: "Erreur de modification",
                                description: err?.message || "Impossible de changer le type de document.",
                              });
                            },
                          }
                        );
                      }}
                      sx={{
                        height: 31,
                        fontSize: "0.78rem",
                        fontWeight: 700,
                        bgcolor: canModifyInvoice ? "#f8fafc" : "#f1f5f9",
                        "& .MuiSelect-select": { py: 0.5, px: 1 },
                      }}
                    >
                      <MenuItem value="facture">📄 Facture</MenuItem>
                      <MenuItem value="proforma">📋 Proforma</MenuItem>
                      <MenuItem value="devis">📝 Devis</MenuItem>
                    </Select>
                    )}
                    <Button
                      size="small"
                      variant="contained"
                      startIcon={<Print />}
                      onClick={() => handlePrintSelected(false)}
                      sx={{ bgcolor: "#4f46e5", "&:hover": { bgcolor: "#4338ca" }, fontWeight: 700 }}
                    >
                      Imprimer / PDF A4
                    </Button>
                    {!isProformaDocument(selected) && selected.numeroProformaInitiale && (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<Print />}
                        onClick={() => handlePrintSelected(true)}
                        sx={{ borderColor: "#6366f1", color: "#4f46e5", fontWeight: 700 }}
                        title="Imprimer un duplicata au format Devis / Proforma initial pour le client"
                      >
                        Version Devis Initial ({selected.numeroProformaInitiale})
                      </Button>
                    )}
                    {isProformaDocument(selected) && (
                      <>
                        <Button
                          size="small"
                          variant="contained"
                          disabled={validateProforma.isPending}
                          startIcon={<CheckCircle />}
                          onClick={() => {
                            if (
                              confirm(
                                `Confirmez-vous la validation de ce devis/proforma ${selected.numero} en Facture Définitive ?\n\nCe document sera désormais comptabilisé dans le chiffre d'affaires officiel et le suivi financier.`
                              )
                            ) {
                              validateProforma.mutate(
                                { id: selected.id },
                                {
                                  onSuccess: (res: any) => {
                                    showToast({
                                      severity: "success",
                                      title: "Facture définitive validée",
                                      description: `${res?.numero || selected.numero} enregistrée dans le chiffre d'affaires officiel.`,
                                    });
                                  },
                                  onError: (err: any) => {
                                    showToast({
                                      severity: "error",
                                      title: "Échec de validation",
                                      description: err?.message || "Impossible de valider cette proforma.",
                                    });
                                  },
                                }
                              );
                            }
                          }}
                          sx={{ bgcolor: "#16a34a", "&:hover": { bgcolor: "#15803d" }, fontWeight: 800 }}
                        >
                          Valider en Facture Définitive
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color="success"
                          disabled={validateProforma.isPending || updateStatut.isPending}
                          startIcon={<CheckCircle />}
                          onClick={async () => {
                            if (
                              confirm(
                                `Confirmez-vous la validation de la proforma ${selected.numero} en Facture Définitive ET son encaissement immédiat ?\n\nLe document deviendra une Facture officielle soldée (Payée) dans la trésorerie et la comptabilité.`
                              )
                            ) {
                              try {
                                const res: any = await validateProforma.mutateAsync({ id: selected.id });
                                await updateStatut.mutateAsync({ id: selected.id, statut: "payee" });
                                showToast({
                                  severity: "success",
                                  title: "Facture validée et encaissée",
                                  description: `${res?.numero || selected.numero} soldée avec succès.`,
                                });
                              } catch (err: any) {
                                console.error("Erreur validation & encaissement:", err);
                                showToast({
                                  severity: "error",
                                  title: "Erreur lors de l'encaissement",
                                  description: err?.message || "Impossible de valider et encaisser ce document.",
                                });
                              }
                            }
                          }}
                          sx={{ fontWeight: 700 }}
                        >
                          Valider & Encaisser
                        </Button>
                      </>
                    )}
                    {canModifyInvoice && (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<Edit />}
                        onClick={() => openEditModal(selected)}
                      >
                        Modifier
                      </Button>
                    )}
                    {(selected.statut !== "annulee" || (selectedPaymentSummary?.netEncaisse || 0) > 0) && (
                      <Button
                        size="small"
                        variant="outlined"
                        color="primary"
                        startIcon={<AccountBalanceWallet />}
                        onClick={() => openPaymentModal(selected)}
                        sx={{ fontWeight: 700 }}
                      >
                        Encaisser / Rembourser
                      </Button>
                    )}
                    {!isProformaDocument(selected) && selected.statut !== "payee" && selected.statut !== "annulee" && (
                      <Button
                        size="small"
                        color="success"
                        variant="outlined"
                        disabled={updateStatut.isPending}
                        startIcon={<CheckCircle />}
                        onClick={() =>
                          updateStatut.mutate(
                            { id: selected.id, statut: "payee" },
                            {
                              onSuccess: () => {
                                showToast({
                                  severity: "success",
                                  title: "Paiement enregistré",
                                  description: `Facture ${selected.numero} marquée comme payée.`,
                                });
                              },
                              onError: (err: any) => {
                                showToast({
                                  severity: "error",
                                  title: "Erreur de mise à jour",
                                  description: err?.message || "Impossible de marquer cette facture comme payée.",
                                });
                              },
                            }
                          )
                        }
                      >
                        Marquer Payée
                      </Button>
                    )}
                    {canModifyInvoice && !isProformaDocument(selected) && selected.statut !== "annulee" && selected.statut !== "payee" && (
                      <Button
                        size="small"
                        color="warning"
                        variant="outlined"
                        disabled={updateStatut.isPending}
                        onClick={() => {
                          if (confirm(`Confirmez-vous l'annulation comptable de la facture ${selected.numero} ?\n\nLe document restera enregistré pour la traçabilité fiscale mais sera retiré du chiffre d'affaires et des créances en attente.`)) {
                            updateStatut.mutate(
                              { id: selected.id, statut: "annulee" },
                              {
                                onSuccess: () => {
                                  showToast({
                                    severity: "info",
                                    title: "Facture annulée",
                                    description: `${selected.numero} archivée pour la piste d'audit légale.`,
                                  });
                                },
                                onError: (err: any) => {
                                  showToast({
                                    severity: "error",
                                    title: "Erreur d'annulation",
                                    description: err?.message || "Impossible d'annuler cette facture.",
                                  });
                                },
                              }
                            );
                          }
                        }}
                        sx={{ fontWeight: 700 }}
                      >
                        Annuler la Facture
                      </Button>
                    )}
                    {canModifyInvoice && isProformaDocument(selected) && (
                      <IconButton
                        size="small"
                        color="error"
                        disabled={deleteFacture.isPending}
                        title="Supprimer ce devis/proforma (Non comptabilisé)"
                        onClick={() => {
                          if (confirm(`Confirmez-vous la suppression du devis/proforma ${selected.numero} ?`)) {
                            deleteFacture.mutate(selected.id, {
                              onSuccess: () => {
                                showToast({
                                  severity: "info",
                                  title: "Document supprimé",
                                  description: `Le devis / proforma ${selected.numero} a été supprimé.`,
                                });
                              },
                              onError: (err: any) => {
                                showToast({
                                  severity: "error",
                                  title: "Suppression impossible",
                                  description: err?.message || "Impossible de supprimer ce document.",
                                });
                              },
                            });
                          }
                        }}
                      >
                        <Delete fontSize="small" />
                      </IconButton>
                    )}
                  </Stack>
                </Stack>

                {/* VISUAL A4 SHEET SIMULATION */}
                <Box
                  sx={{
                    border: "1px solid #e2e8f0",
                    borderRadius: 2,
                    p: 3,
                    bgcolor: "#ffffff",
                    position: "relative",
                  }}
                >
                  {/* HEADER */}
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" pb={2} mb={2} borderBottom="2px solid #f8fafc">
                    <Box>
                      <Typography variant="h6" fontWeight={900} color="#0f172a" letterSpacing="-0.3px">
                        {tenantFiscalConfig.nom}
                      </Typography>
                      {tenantFiscalConfig.adresse && (
                        <Typography variant="caption" color="text.secondary" display="block">
                          📍 {tenantFiscalConfig.adresse}
                        </Typography>
                      )}
                      {(tenantFiscalConfig.telephone || tenantFiscalConfig.email) && (
                        <Typography variant="caption" color="text.secondary" display="block">
                          📞 {tenantFiscalConfig.telephone} {tenantFiscalConfig.email && `· ✉️ ${tenantFiscalConfig.email}`}
                        </Typography>
                      )}
                      <Stack direction="row" spacing={1} mt={0.8}>
                        <Chip
                          size="small"
                          label={`NIF : ${tenantFiscalConfig.nif}`}
                          sx={{ fontSize: "0.7rem", height: 20, bgcolor: "#f1f5f9", fontWeight: 700 }}
                        />
                        <Chip
                          size="small"
                          label={`STAT : ${tenantFiscalConfig.stat}`}
                          sx={{ fontSize: "0.7rem", height: 20, bgcolor: "#f1f5f9", fontWeight: 700 }}
                        />
                      </Stack>
                    </Box>

                    <Box sx={{ textAlign: "right" }}>
                      <Typography variant="h6" fontWeight={900} color="#1e293b">
                        {selected.typeDocument === "devis"
                          ? "DEVIS"
                          : selected.typeDocument === "proforma"
                          ? "FACTURE PROFORMA"
                          : "FACTURE"}
                      </Typography>
                      <Typography variant="body2" fontWeight={800} color="#4f46e5">
                        {selected.numero}
                      </Typography>
                      {selected.numeroProformaInitiale && !isProformaDocument(selected) && (
                        <Typography variant="caption" sx={{ color: "#4338ca", fontWeight: 700, display: "block", mt: 0.3 }}>
                          Réf. Devis d'origine : {selected.numeroProformaInitiale}
                        </Typography>
                      )}
                      <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                        Date : <strong>{new Date(selected.date).toLocaleDateString('fr-FR')}</strong>
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        Échéance : <strong>{selected.dueDate ? new Date(selected.dueDate).toLocaleDateString('fr-FR') : "À réception"}</strong>
                      </Typography>
                    </Box>
                  </Stack>

                  {/* CLIENT & AGENCY BLOCK */}
                  <Grid container spacing={2} mb={2.5}>
                    <Grid item xs={12} sm={6}>
                      <Box sx={{ p: 1.5, bgcolor: "#f8fafc", borderRadius: 2, border: "1px solid #e2e8f0", height: "100%" }}>
                        <Typography variant="caption" fontWeight={800} color="#64748b" textTransform="uppercase">
                          Facturé à (Client)
                        </Typography>
                        <Typography variant="subtitle2" fontWeight={800} color="#0f172a" mt={0.5}>
                          {selected.clientNom}
                        </Typography>
                        {selected.clientTelephone && (
                          <Typography variant="caption" color="text.secondary" display="block">
                            📞 {selected.clientTelephone}
                          </Typography>
                        )}
                        {selected.clientEmail && (
                          <Typography variant="caption" color="text.secondary" display="block">
                            ✉️ {selected.clientEmail}
                          </Typography>
                        )}
                        {selected.clientAdresse && (
                          <Typography variant="caption" color="text.secondary" display="block">
                            🏠 {selected.clientAdresse}
                          </Typography>
                        )}
                        {selected.agenceVoyage ? (
                          <Box sx={{ mt: 1, bgcolor: "#eef2ff", border: "1px solid #c7d2fe", p: 0.6, borderRadius: 1 }}>
                            <Typography variant="caption" fontWeight={700} color="#3730a3">
                              ✈️ Agence : <strong>{selected.agenceVoyage}</strong>
                            </Typography>
                          </Box>
                        ) : (
                          <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                            Client direct
                          </Typography>
                        )}
                      </Box>
                    </Grid>

                    <Grid item xs={12} sm={6}>
                      <Box sx={{ p: 1.5, bgcolor: "#f8fafc", borderRadius: 2, border: "1px solid #e2e8f0", height: "100%" }}>
                        <Typography variant="caption" fontWeight={800} color="#64748b" textTransform="uppercase">
                          Modalités de Règlement
                        </Typography>
                        <Typography variant="body2" fontWeight={700} color="#0f172a" mt={0.5}>
                          Mode : {getPaymentLabel(selected.modePaiement)}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block">
                          Source prestation : {selected.source}
                        </Typography>
                        {selected.statut === "payee" && selected.datePaiement && (
                          <Typography variant="caption" color="#166534" fontWeight={700} display="block" mt={0.5}>
                            ✓ Règlement soldé le {new Date(selected.datePaiement).toLocaleDateString('fr-FR')}
                          </Typography>
                        )}
                        {selectedPaymentSummary && (selectedPaymentSummary.netEncaisse > 0 || selectedPaymentSummary.totalRembourse > 0) && (
                          <Box sx={{ mt: 1, p: 1, bgcolor: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 1.5 }}>
                            <Typography variant="caption" color="#166534" fontWeight={800} display="block">
                              ✓ Net encaissé : {selectedPaymentSummary.netEncaisse.toLocaleString('fr-FR')} Ar
                              {selectedPaymentSummary.totalRembourse > 0
                                ? ` (remboursé : ${selectedPaymentSummary.totalRembourse.toLocaleString('fr-FR')} Ar)`
                                : ""}
                            </Typography>
                            <Typography variant="caption" color="#047857" display="block" sx={{ fontSize: "0.68rem" }}>
                              Reste à recouvrer : {selectedPaymentSummary.resteAPayer.toLocaleString('fr-FR')} Ar
                            </Typography>
                          </Box>
                        )}
                        {selectedFacturePaiements.length > 0 && (
                          <Box sx={{ mt: 1, pt: 0.8, borderTop: "1px dashed #cbd5e1" }}>
                            <Typography variant="caption" fontWeight={800} color="#475569" display="block" mb={0.4}>
                              Journal des paiements ({selectedFacturePaiements.length})
                            </Typography>
                            <Stack spacing={0.4}>
                              {selectedFacturePaiements.map((p) => (
                                <Stack key={p.id} direction="row" justifyContent="space-between" alignItems="center" sx={{ fontSize: "0.7rem" }}>
                                  <Typography variant="caption" color="text.secondary">
                                    {p.dateYMD} · {p.type === "remboursement" ? "Remb." : p.type === "acompte" ? "Acompte" : "Règlement"} ({getPaymentLabel(p.modePaiement)})
                                    {p.reference ? ` · ${p.reference}` : ""}
                                  </Typography>
                                  <Typography
                                    variant="caption"
                                    fontWeight={800}
                                    color={p.type === "remboursement" ? "error.main" : "success.main"}
                                  >
                                    {p.type === "remboursement" ? "-" : "+"}
                                    {Number(p.montant || 0).toLocaleString("fr-FR")} Ar
                                  </Typography>
                                </Stack>
                              ))}
                            </Stack>
                          </Box>
                        )}
                        {selected.notes && (
                          <Typography variant="caption" color="text.secondary" display="block" mt={0.8} sx={{ fontStyle: "italic" }}>
                            Note : {selected.notes}
                          </Typography>
                        )}

                        {/* Coordonnées de règlement selon l'ordre configuré */}
                        <Box sx={{ mt: 1, pt: 1, borderTop: "1px dashed #cbd5e1" }}>
                          <Typography variant="caption" fontWeight={700} color="#475569" display="block" mb={0.3}>
                            Conditions de règlement :
                          </Typography>
                          {tenantFiscalConfig.ordreReglement === "rib_first" ? (
                            <>
                              {tenantFiscalConfig.rib && (
                                <Typography variant="caption" color="text.secondary" display="block">
                                  🏦 RIB : <strong>{tenantFiscalConfig.rib}</strong> {tenantFiscalConfig.nomCompte && `(${tenantFiscalConfig.nomCompte})`}
                                </Typography>
                              )}
                              {tenantFiscalConfig.mvola && (
                                <Typography variant="caption" color="text.secondary" display="block">
                                  📱 MVola : <strong>{tenantFiscalConfig.mvola}</strong> {tenantFiscalConfig.nomCompteMvola && `(${tenantFiscalConfig.nomCompteMvola})`}
                                </Typography>
                              )}
                            </>
                          ) : (
                            <>
                              {tenantFiscalConfig.mvola && (
                                <Typography variant="caption" color="text.secondary" display="block">
                                  📱 MVola : <strong>{tenantFiscalConfig.mvola}</strong> {tenantFiscalConfig.nomCompteMvola && `(${tenantFiscalConfig.nomCompteMvola})`}
                                </Typography>
                              )}
                              {tenantFiscalConfig.rib && (
                                <Typography variant="caption" color="text.secondary" display="block">
                                  🏦 RIB : <strong>{tenantFiscalConfig.rib}</strong> {tenantFiscalConfig.nomCompte && `(${tenantFiscalConfig.nomCompte})`}
                                </Typography>
                              )}
                            </>
                          )}
                          {tenantFiscalConfig.conditionsReglementNotes && (
                            <Typography variant="caption" color="text.secondary" display="block" sx={{ fontStyle: "italic", mt: 0.3 }}>
                              Note : {tenantFiscalConfig.conditionsReglementNotes}
                            </Typography>
                          )}
                        </Box>
                      </Box>
                    </Grid>
                  </Grid>

                  {/* ITEMS TABLE */}
                  <Box sx={{ border: "1px solid #e2e8f0", borderRadius: 1.5, overflow: "hidden", mb: 2 }}>
                    <Box sx={{ display: "grid", gridTemplateColumns: "1fr 70px 110px 120px", p: 1, bgcolor: "#f1f5f9", fontWeight: 800, fontSize: "0.75rem", color: "#334155" }}>
                      <Box>Description</Box>
                      <Box sx={{ textAlign: "center" }}>Qté</Box>
                      <Box sx={{ textAlign: "right" }}>Prix Unit.</Box>
                      <Box sx={{ textAlign: "right" }}>Total</Box>
                    </Box>
                    {(selected.lignes || []).map((l, i) => (
                      <Box
                        key={i}
                        sx={{
                          display: "grid",
                          gridTemplateColumns: "1fr 70px 110px 120px",
                          p: 1,
                          borderTop: "1px solid #f1f5f9",
                          fontSize: "0.82rem",
                          alignItems: "center",
                        }}
                      >
                        <Box>
                          <Typography variant="body2" fontWeight={600} color="#0f172a" fontSize="0.82rem">
                            {l.description}
                          </Typography>
                          {l.stayPeriodText && (
                            <Typography variant="caption" sx={{ color: "#4f46e5", fontWeight: 700, display: "block" }}>
                              📅 Séjour : {l.stayPeriodText}
                            </Typography>
                          )}
                          {l.noteSpeciale && (
                            <Typography variant="caption" color="text.secondary" sx={{ fontStyle: "italic" }}>
                              {l.noteSpeciale}
                            </Typography>
                          )}
                        </Box>
                        <Box sx={{ textAlign: "center", fontWeight: 600 }}>{l.qte}</Box>
                        <Box sx={{ textAlign: "right", color: "text.secondary" }}>{l.pu.toLocaleString('fr-FR')} Ar</Box>
                        <Box sx={{ textAlign: "right", fontWeight: 700 }}>{(l.qte * l.pu).toLocaleString('fr-FR')} Ar</Box>
                      </Box>
                    ))}
                  </Box>

                  {/* TOTALS BOX */}
                  <Stack direction="row" justifyContent="flex-end">
                    <Box sx={{ width: 290, p: 1.5, bgcolor: "#f8fafc", borderRadius: 2, border: "1px solid #e2e8f0" }}>
                      <Stack direction="row" justifyContent="space-between" mb={0.5}>
                        <Typography variant="body2" color="text.secondary">Sous-total brut :</Typography>
                        <Typography variant="body2" fontWeight={600}>
                          {(selected.sousTotal || (selected.lignes || []).reduce((s, l) => s + l.qte * l.pu, 0)).toLocaleString('fr-FR')} Ar
                        </Typography>
                      </Stack>

                      {selected.remiseMontant && selected.remiseMontant > 0 ? (
                        <Stack direction="row" justifyContent="space-between" mb={0.5}>
                          <Typography variant="body2" color="#059669" fontWeight={600}>
                            Remise ({selected.remisePourcentage}%) :
                          </Typography>
                          <Typography variant="body2" color="#059669" fontWeight={700}>
                            - {selected.remiseMontant.toLocaleString('fr-FR')} Ar
                          </Typography>
                        </Stack>
                      ) : null}

                      {selectedPaymentSummary && selectedPaymentSummary.netEncaisse > 0 ? (
                        <>
                          <Stack direction="row" justifyContent="space-between" mb={0.5}>
                            <Typography variant="body2" color="text.secondary">Total TTC :</Typography>
                            <Typography variant="body2" fontWeight={600}>
                              {selected.totalTTC.toLocaleString('fr-FR')} Ar
                            </Typography>
                          </Stack>
                          <Stack direction="row" justifyContent="space-between" mb={0.5}>
                            <Typography variant="body2" color="#059669" fontWeight={600}>
                              Net encaissé ({getPaymentLabel(selected.modePaiement || (selected as any).methodePaiementAccompte || "especes")}) :
                            </Typography>
                            <Typography variant="body2" color="#059669" fontWeight={700}>
                              - {selectedPaymentSummary.netEncaisse.toLocaleString('fr-FR')} Ar
                            </Typography>
                          </Stack>
                          <Divider sx={{ my: 1 }} />
                          <Stack direction="row" justifyContent="space-between" alignItems="center">
                            <Typography variant="subtitle2" fontWeight={800} color="#0f172a">Reste à payer :</Typography>
                            <Typography variant="h6" fontWeight={900} color="#4f46e5">
                              {selectedPaymentSummary.resteAPayer.toLocaleString('fr-FR')} Ar
                            </Typography>
                          </Stack>
                        </>
                      ) : (
                        <>
                          <Divider sx={{ my: 1 }} />
                          <Stack direction="row" justifyContent="space-between" alignItems="center">
                            <Typography variant="subtitle2" fontWeight={800} color="#0f172a">Net à payer :</Typography>
                            <Typography variant="h6" fontWeight={900} color="#4f46e5">
                              {selected.totalTTC.toLocaleString('fr-FR')} Ar
                            </Typography>
                          </Stack>
                        </>
                      )}
                    </Box>
                  </Stack>

                  {/* LEGAL FOOTER */}
                  <Box mt={3} pt={1.5} borderTop="1px dashed #cbd5e1">
                    <Typography variant="caption" color="text.secondary" display="block">
                      {tenantFiscalConfig.nom} — NIF : {tenantFiscalConfig.nif} | STAT : {tenantFiscalConfig.stat} {tenantFiscalConfig.rcs && `| RCS : ${tenantFiscalConfig.rcs}`}
                    </Typography>
                    <Typography variant="caption" color="#94a3b8" display="block">
                      TVA non applicable — Régime de l'Impôt Synthétique.
                    </Typography>
                  </Box>
                </Box>
              </Paper>
            )}
          </Grid>
        </Grid>

      {/* MODAL CREATION / EDITION FACTURE */}
      <Dialog open={modalOpen} onClose={() => setModalOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, pb: 1, borderBottom: "1px solid #f1f5f9" }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <span>{isEditing ? "Modifier la Facture" : "Créer une Nouvelle Facture"}</span>
            <IconButton size="small" onClick={() => setModalOpen(false)}>
              <Close fontSize="small" />
            </IconButton>
          </Stack>
        </DialogTitle>

        <DialogContent sx={{ pt: 2.5 }}>
          <Stack spacing={2.5}>
            {modalError && (
              <Alert severity="error" onClose={() => setModalError(null)} sx={{ borderRadius: 2 }}>
                {modalError}
              </Alert>
            )}
            {/* SECTION 1: CLIENT & AGENCE */}
            <Box>
              <Typography variant="subtitle2" fontWeight={800} color="#0f172a" mb={1.5}>
                1. Identification du Client & Agence
              </Typography>
              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <Autocomplete
                    freeSolo
                    options={clients || []}
                    getOptionLabel={(opt) => (typeof opt === "string" ? opt : opt?.nom || "")}
                    value={formClient.clientNom}
                    onChange={(_, val) => {
                      if (val && typeof val !== "string") {
                        setFormClient({
                          clientId: val.id,
                          clientNom: val.nom || "",
                          clientTelephone: val.telephone || "",
                          clientEmail: val.email || "",
                          clientAdresse: val.adresse || "",
                          agenceVoyage: val.agenceVoyage || "",
                        });
                      } else if (typeof val === "string") {
                        setFormClient((prev) => ({ ...prev, clientNom: val }));
                      }
                    }}
                    onInputChange={(_, newInputValue, reason) => {
                      if (reason === "input" || reason === "clear") {
                        const matched = (clients || []).find(
                          (c) => (c.nom || "").trim().toLowerCase() === newInputValue.trim().toLowerCase()
                        );
                        setFormClient((prev) => ({
                          ...prev,
                          clientNom: newInputValue,
                          clientId: matched ? matched.id : "",
                        }));
                      }
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        size="small"
                        label="Nom du Client *"
                        placeholder="Rechercher ou saisir un nom"
                        required
                      />
                    )}
                  />
                </Grid>

                <Grid item xs={12} sm={6}>
                  <Autocomplete
                    freeSolo
                    options={knownAgencies}
                    value={formClient.agenceVoyage}
                    onChange={(_, val) => {
                      setFormClient(prev => ({ ...prev, agenceVoyage: val || "" }));
                    }}
                    onInputChange={(_, newInputValue) => {
                      setFormClient(prev => ({ ...prev, agenceVoyage: newInputValue }));
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        size="small"
                        label="Agence de Voyage (si applicable)"
                        placeholder="Ex: Madagascar Tours, Lemur Travel..."
                        InputProps={{
                          ...params.InputProps,
                          startAdornment: (
                            <>
                              <InputAdornment position="start">
                                <FlightTakeoff fontSize="small" color="action" />
                              </InputAdornment>
                              {params.InputProps.startAdornment}
                            </>
                          ),
                        }}
                      />
                    )}
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    size="small"
                    label="Téléphone"
                    fullWidth
                    value={formClient.clientTelephone}
                    onChange={(e) => setFormClient(prev => ({ ...prev, clientTelephone: e.target.value }))}
                    placeholder="034 00 000 00"
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    size="small"
                    label="E-mail"
                    fullWidth
                    value={formClient.clientEmail}
                    onChange={(e) => setFormClient(prev => ({ ...prev, clientEmail: e.target.value }))}
                    placeholder="client@domaine.com"
                  />
                </Grid>

                <Grid item xs={12} sm={4}>
                  <TextField
                    size="small"
                    label="Adresse"
                    fullWidth
                    value={formClient.clientAdresse}
                    onChange={(e) => setFormClient(prev => ({ ...prev, clientAdresse: e.target.value }))}
                    placeholder="Ville / Adresse"
                  />
                </Grid>
              </Grid>
            </Box>

            <Divider />

            {/* SECTION 2: MODALITÉS & DATES */}
            <Box>
              <Typography variant="subtitle2" fontWeight={800} color="#0f172a" mb={1.5}>
                2. Type, Source, Dates & Règlement
              </Typography>
              <Grid container spacing={2}>
                <Grid item xs={12} sm={3}>
                  <TextField
                    size="small"
                    select
                    label="Type de Document"
                    fullWidth
                    disabled={
                      isEditing &&
                      Boolean(
                        editingFactureId &&
                          !isProformaDocument(factures?.find((f) => f.id === editingFactureId))
                      )
                    }
                    value={formMeta.typeDocument || "facture"}
                    onChange={(e) => setFormMeta(prev => ({ ...prev, typeDocument: e.target.value as any }))}
                  >
                    <MenuItem value="facture">📄 Facture (Standard)</MenuItem>
                    <MenuItem value="proforma">📋 Facture Proforma</MenuItem>
                    <MenuItem value="devis">📝 Devis</MenuItem>
                  </TextField>
                </Grid>

                <Grid item xs={12} sm={3}>
                  <TextField
                    size="small"
                    select
                    label="Source de la Prestation"
                    fullWidth
                    value={formMeta.source}
                    onChange={(e) => setFormMeta(prev => ({ ...prev, source: e.target.value as any }))}
                  >
                    <MenuItem value="Hebergement">Hébergement</MenuItem>
                    <MenuItem value="Restaurant">Restaurant</MenuItem>
                    <MenuItem value="Evenement">Événement</MenuItem>
                  </TextField>
                </Grid>

                <Grid item xs={12} sm={3}>
                  <TextField
                    size="small"
                    select
                    label="Mode de Règlement *"
                    fullWidth
                    value={formMeta.modePaiement}
                    onChange={(e) => setFormMeta(prev => ({ ...prev, modePaiement: e.target.value }))}
                  >
                    {PAYMENT_MODES.map((pm) => (
                      <MenuItem key={pm.value} value={pm.value}>
                        {pm.label}
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>

                <Grid item xs={12} sm={3}>
                  <TextField
                    size="small"
                    select
                    label="Statut du Règlement"
                    fullWidth
                    value={formMeta.statut}
                    onChange={(e) => setFormMeta(prev => ({ ...prev, statut: e.target.value as any }))}
                  >
                    <MenuItem value="emise">Envoyée / En attente</MenuItem>
                    <MenuItem value="payee">Payée (Acquittée)</MenuItem>
                    <MenuItem value="annulee">Annulée</MenuItem>
                  </TextField>
                </Grid>

                <Grid item xs={12} sm={3}>
                  <TextField
                    size="small"
                    type="date"
                    label="Date d'émission"
                    fullWidth
                    value={formMeta.date}
                    onChange={(e) => setFormMeta(prev => ({ ...prev, date: e.target.value }))}
                    InputLabelProps={{ shrink: true }}
                  />
                </Grid>

                <Grid item xs={12} sm={3}>
                  <TextField
                    size="small"
                    type="date"
                    label="Date d'échéance"
                    fullWidth
                    value={formMeta.dueDate}
                    onChange={(e) => setFormMeta(prev => ({ ...prev, dueDate: e.target.value }))}
                    InputLabelProps={{ shrink: true }}
                  />
                </Grid>

                {formMeta.statut === "payee" && (
                  <Grid item xs={12} sm={3}>
                    <TextField
                      size="small"
                      type="date"
                      label="Date de paiement"
                      fullWidth
                      value={formMeta.datePaiement}
                      onChange={(e) => setFormMeta(prev => ({ ...prev, datePaiement: e.target.value }))}
                      InputLabelProps={{ shrink: true }}
                    />
                  </Grid>
                )}

                <Grid item xs={12} sm={3}>
                  <TextField
                    size="small"
                    type="number"
                    label="Acompte déjà versé (Ar)"
                    fullWidth
                    value={formMeta.accompte || ""}
                    onChange={(e) => setFormMeta(prev => ({ ...prev, accompte: parseFloat(e.target.value || "0") }))}
                    placeholder="0"
                  />
                </Grid>

                {Number(formMeta.accompte || 0) > 0 && (
                  <Grid item xs={12} sm={3}>
                    <TextField
                      size="small"
                      select
                      label="Mode de l'acompte"
                      fullWidth
                      value={formMeta.methodePaiementAccompte || "especes"}
                      onChange={(e) => setFormMeta(prev => ({ ...prev, methodePaiementAccompte: e.target.value }))}
                    >
                      {PAYMENT_MODES.map((pm) => (
                        <MenuItem key={pm.value} value={pm.value}>
                          {pm.label}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>
                )}
              </Grid>
            </Box>

            <Divider />

            {/* SECTION 3: LIGNES D'ARTICLES */}
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5}>
                <Typography variant="subtitle2" fontWeight={800} color="#0f172a">
                  3. Détail des Prestations
                </Typography>
                <Button
                  size="small"
                  startIcon={<Add />}
                  onClick={() => setFormLignes(prev => [...prev, { description: "Nouvelle prestation", qte: 1, pu: 50000 }])}
                >
                  Ajouter une ligne
                </Button>
              </Stack>

              <Stack spacing={1.5}>
                {formLignes.map((ligne, idx) => (
                  <Paper key={idx} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                    <Grid container spacing={1.5} alignItems="center">
                      <Grid item xs={12} sm={5}>
                        <TextField
                          size="small"
                          label="Description"
                          fullWidth
                          value={ligne.description}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormLignes(prev => prev.map((l, i) => i === idx ? { ...l, description: val } : l));
                          }}
                        />
                      </Grid>

                      <Grid item xs={4} sm={2}>
                        <TextField
                          size="small"
                          type="number"
                          label="Qté"
                          fullWidth
                          value={Number.isFinite(ligne.qte) ? ligne.qte : ""}
                          inputProps={{ min: 1 }}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const val = raw === "" ? ("" as any) : Math.max(1, parseInt(raw, 10) || 1);
                            setFormLignes(prev => prev.map((l, i) => i === idx ? { ...l, qte: val } : l));
                          }}
                          onBlur={() => {
                            setFormLignes(prev =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, qte: Math.max(1, Number(l.qte) || 1) } : l
                              )
                            );
                          }}
                        />
                      </Grid>

                      <Grid item xs={6} sm={2.5}>
                        <TextField
                          size="small"
                          type="number"
                          label="Prix Unitaire (Ar)"
                          fullWidth
                          value={Number.isFinite(ligne.pu) ? ligne.pu : ""}
                          inputProps={{ min: 0 }}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const val = raw === "" ? ("" as any) : Math.max(0, parseFloat(raw) || 0);
                            setFormLignes(prev => prev.map((l, i) => i === idx ? { ...l, pu: val } : l));
                          }}
                          onBlur={() => {
                            setFormLignes(prev =>
                              prev.map((l, i) =>
                                i === idx ? { ...l, pu: Math.max(0, Number(l.pu) || 0) } : l
                              )
                            );
                          }}
                        />
                      </Grid>

                      <Grid item xs={10} sm={2}>
                        <Typography variant="body2" fontWeight={800} color="#4f46e5" textAlign="right">
                          {((Number(ligne.qte) || 0) * (Number(ligne.pu) || 0)).toLocaleString('fr-FR')} Ar
                        </Typography>
                      </Grid>

                      <Grid item xs={2} sm={0.5} textAlign="right">
                        {formLignes.length > 1 && (
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => setFormLignes(prev => prev.filter((_, i) => i !== idx))}
                          >
                            <Delete fontSize="small" />
                          </IconButton>
                        )}
                      </Grid>
                    </Grid>
                  </Paper>
                ))}
              </Stack>
            </Box>

            <Divider />

            {/* SECTION 4: RABAIS / REMISE (0 - 10%) & CALCULS */}
            <Box sx={{ p: 2, bgcolor: "#f8fafc", borderRadius: 2.5, border: "1px solid #e2e8f0" }}>
              <Grid container spacing={3} alignItems="center">
                <Grid item xs={12} sm={6}>
                  <Typography variant="subtitle2" fontWeight={800} color="#0f172a" mb={0.5}>
                    Rabais Commercial Responsable (Max 10%)
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block" mb={1.5}>
                    Ajustez le taux de remise accordé (limité à 10% maximum).
                  </Typography>

                  <Stack direction="row" spacing={2} alignItems="center">
                    <Slider
                      value={formMeta.remisePourcentage}
                      min={0}
                      max={10}
                      step={0.5}
                      onChange={(_, val) => setFormMeta(prev => ({ ...prev, remisePourcentage: val as number }))}
                      sx={{ color: "#4f46e5" }}
                    />
                    <TextField
                      size="small"
                      type="number"
                      value={formMeta.remisePourcentage}
                      inputProps={{ min: 0, max: 10, step: 0.5 }}
                      onChange={(e) => {
                        const val = Math.min(10, Math.max(0, parseFloat(e.target.value || "0")));
                        setFormMeta(prev => ({ ...prev, remisePourcentage: val }));
                      }}
                      InputProps={{
                        endAdornment: <InputAdornment position="end">%</InputAdornment>,
                      }}
                      sx={{ width: 100 }}
                    />
                  </Stack>
                </Grid>

                <Grid item xs={12} sm={6}>
                  <Box sx={{ p: 1.5, bgcolor: "#ffffff", borderRadius: 2, border: "1px solid #e2e8f0" }}>
                    <Stack direction="row" justifyContent="space-between" mb={0.5}>
                      <Typography variant="body2" color="text.secondary">Sous-total brut :</Typography>
                      <Typography variant="body2" fontWeight={700}>
                        {formCalculations.rawSubTotal.toLocaleString('fr-FR')} Ar
                      </Typography>
                    </Stack>

                    {formCalculations.remiseMontant > 0 && (
                      <Stack direction="row" justifyContent="space-between" mb={0.5}>
                        <Typography variant="body2" color="#059669" fontWeight={700}>
                          Remise ({formCalculations.remisePct}%) :
                        </Typography>
                        <Typography variant="body2" color="#059669" fontWeight={800}>
                          - {formCalculations.remiseMontant.toLocaleString('fr-FR')} Ar
                        </Typography>
                      </Stack>
                    )}

                    <Divider sx={{ my: 1 }} />

                    {formCalculations.accompte > 0 ? (
                      <>
                        <Stack direction="row" justifyContent="space-between" mb={0.5}>
                          <Typography variant="body2" color="text.secondary">Total TTC :</Typography>
                          <Typography variant="body2" fontWeight={600}>
                            {formCalculations.netTotal.toLocaleString('fr-FR')} Ar
                          </Typography>
                        </Stack>
                        <Stack direction="row" justifyContent="space-between" mb={0.5}>
                          <Typography variant="body2" color="#059669" fontWeight={700}>
                            Acompte déduit :
                          </Typography>
                          <Typography variant="body2" color="#059669" fontWeight={800}>
                            - {formCalculations.accompte.toLocaleString('fr-FR')} Ar
                          </Typography>
                        </Stack>
                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Typography variant="subtitle1" fontWeight={800} color="#0f172a">Reste à Régler :</Typography>
                          <Typography variant="h6" fontWeight={900} color="#4f46e5">
                            {formCalculations.resteAPayer.toLocaleString('fr-FR')} Ar
                          </Typography>
                        </Stack>
                      </>
                    ) : (
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="subtitle1" fontWeight={800} color="#0f172a">Net à Payer :</Typography>
                        <Typography variant="h6" fontWeight={900} color="#4f46e5">
                          {formCalculations.netTotal.toLocaleString('fr-FR')} Ar
                        </Typography>
                      </Stack>
                    )}
                  </Box>
                </Grid>
              </Grid>
            </Box>

            {/* NOTES */}
            <TextField
              size="small"
              label="Notes particulières / Mentions facture"
              fullWidth
              multiline
              rows={2}
              value={formMeta.notes}
              onChange={(e) => setFormMeta(prev => ({ ...prev, notes: e.target.value }))}
              placeholder="Ex: Facture acquittée, règlement par MVola le 19/08..."
            />
          </Stack>
        </DialogContent>

        <DialogActions sx={{ p: 2, borderTop: "1px solid #f1f5f9" }}>
          <Button onClick={() => setModalOpen(false)}>Annuler</Button>
          <Button
            variant="contained"
            onClick={saveFacture}
            disabled={create.isPending || updateFacture.isPending}
            sx={{ bgcolor: "#4f46e5", "&:hover": { bgcolor: "#4338ca" }, px: 3, fontWeight: 700 }}
          >
            {create.isPending || updateFacture.isPending ? "Enregistrement..." : isEditing ? "Enregistrer les modifications" : "Générer la Facture"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* MODAL CONFIGURATION NIF / STAT ÉTABLISSEMENT */}
      <Dialog open={settingsOpen} onClose={() => setSettingsOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>
          Coordonnées & Fiscalité de l'Établissement
        </DialogTitle>
        <DialogContent>
          <Typography variant="caption" color="text.secondary" display="block" mb={2}>
            Ces informations sont dynamiquement liées à votre établissement (Tenant <strong>{tenantId}</strong>) et figureront automatiquement sur toutes vos factures et exports PDF.
          </Typography>

          <Stack spacing={2}>
            <TextField
              size="small"
              label="Nom de l'établissement"
              fullWidth
              value={tenantForm.nom}
              onChange={(e) => setTenantForm(prev => ({ ...prev, nom: e.target.value }))}
            />

            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  label="NIF de l'établissement"
                  fullWidth
                  placeholder="À fournir par le client"
                  value={tenantForm.nif}
                  onChange={(e) => setTenantForm(prev => ({ ...prev, nif: e.target.value }))}
                  helperText="Laissez vide pour afficher 'À fournir par le client'"
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  label="STAT de l'établissement"
                  fullWidth
                  placeholder="À fournir par le client"
                  value={tenantForm.stat}
                  onChange={(e) => setTenantForm(prev => ({ ...prev, stat: e.target.value }))}
                  helperText="Laissez vide pour afficher 'À fournir par le client'"
                />
              </Grid>
            </Grid>

            <TextField
              size="small"
              label="RCS (optionnel)"
              fullWidth
              value={tenantForm.rcs}
              onChange={(e) => setTenantForm(prev => ({ ...prev, rcs: e.target.value }))}
            />

            <TextField
              size="small"
              label="Adresse physique"
              fullWidth
              placeholder="Ex: Andasibe Mpangalatsary, Madagascar"
              value={tenantForm.adresse}
              onChange={(e) => setTenantForm(prev => ({ ...prev, adresse: e.target.value }))}
            />

            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  label="Téléphone officiel"
                  fullWidth
                  value={tenantForm.telephone}
                  onChange={(e) => setTenantForm(prev => ({ ...prev, telephone: e.target.value }))}
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  size="small"
                  label="E-mail officiel"
                  fullWidth
                  value={tenantForm.email}
                  onChange={(e) => setTenantForm(prev => ({ ...prev, email: e.target.value }))}
                />
              </Grid>
            </Grid>

            <Box sx={{ p: 2, bgcolor: "#f8fafc", borderRadius: 2, border: "1px solid #e2e8f0" }}>
              <Typography variant="subtitle2" fontWeight={800} color="#1e293b" mb={0.5}>
                💳 Coordonnées & Conditions de Règlement
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block" mb={2}>
                Configurez l'ordre d'affichage et les coordonnées bancaires / mobile money imprimées sur vos factures.
              </Typography>

              {/* Sélecteur d'ordre d'affichage */}
              <TextField
                select
                size="small"
                fullWidth
                label="Ordre d'affichage sur les factures et reçus"
                value={tenantForm.ordreReglement}
                onChange={(e) => setTenantForm(prev => ({ ...prev, ordreReglement: e.target.value as any }))}
                sx={{ mb: 2 }}
                helperText="Définit quelle modalité est mise en avant en premier"
              >
                <MenuItem value="mvola_first">
                  1. Mobile Money (MVola) en premier, puis 2. Virement bancaire (RIB)
                </MenuItem>
                <MenuItem value="rib_first">
                  1. Virement bancaire (RIB) en premier, puis 2. Mobile Money (MVola)
                </MenuItem>
              </TextField>

              {/* Bloc Mobile Money (MVola) */}
              <Typography variant="caption" fontWeight={800} color="#475569" textTransform="uppercase" display="block" mb={1}>
                📱 Mobile Money (MVola)
              </Typography>
              <Grid container spacing={2} mb={2}>
                <Grid item xs={12} sm={6}>
                  <TextField
                    size="small"
                    label="Numéro MVola"
                    fullWidth
                    placeholder="034 00 000 00"
                    value={tenantForm.mvola}
                    onChange={(e) => setTenantForm(prev => ({ ...prev, mvola: e.target.value }))}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    size="small"
                    label="Nom du titulaire / compte MVola"
                    fullWidth
                    placeholder="Ex: RAHANTAMALALA VERONIQUE Elisette"
                    value={tenantForm.nomCompteMvola}
                    onChange={(e) => setTenantForm(prev => ({ ...prev, nomCompteMvola: e.target.value }))}
                    helperText="Nom du destinataire Telma affiché au client"
                  />
                </Grid>
              </Grid>

              {/* Bloc Virement Bancaire (RIB) */}
              <Typography variant="caption" fontWeight={800} color="#475569" textTransform="uppercase" display="block" mb={1}>
                🏦 Virement Bancaire (RIB)
              </Typography>
              <Grid container spacing={2} mb={2}>
                <Grid item xs={12} sm={6}>
                  <TextField
                    size="small"
                    label="RIB (Banque)"
                    fullWidth
                    placeholder="00000 00000 00000000000 00"
                    value={tenantForm.rib}
                    onChange={(e) => setTenantForm(prev => ({ ...prev, rib: e.target.value }))}
                    helperText="Numéro de compte / RIB officiel"
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    size="small"
                    label="Nom du titulaire compte bancaire"
                    fullWidth
                    placeholder="Ex: SARL HOTEL RESHPRO"
                    value={tenantForm.nomCompte}
                    onChange={(e) => setTenantForm(prev => ({ ...prev, nomCompte: e.target.value }))}
                    helperText="Titulaire officiel du compte bancaire"
                  />
                </Grid>
              </Grid>

              {/* Notes additionnelles pour le règlement */}
              <TextField
                size="small"
                label="Consignes ou mentions additionnelles de règlement (Optionnel)"
                fullWidth
                multiline
                rows={2}
                placeholder="Ex: Merci de mentionner votre nom et numéro de facture en référence du transfert."
                value={tenantForm.conditionsReglementNotes}
                onChange={(e) => setTenantForm(prev => ({ ...prev, conditionsReglementNotes: e.target.value }))}
              />
            </Box>

            <Divider sx={{ my: 0.5 }} />

            <Typography variant="body2" fontWeight={700}>
              Cachet & Signature de l'établissement
            </Typography>

            <Box sx={{ p: 1.5, border: "1px dashed #cbd5e1", borderRadius: 2, bgcolor: "#f8fafc" }}>
              <Stack spacing={1.5}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: "none" }}
                  onChange={handleCachetUpload}
                />
                <Button
                  variant="outlined"
                  startIcon={<CloudUpload />}
                  onClick={() => fileInputRef.current?.click()}
                  sx={{
                    textTransform: "none",
                    fontWeight: 700,
                    bgcolor: "#ffffff",
                    borderColor: "#3b82f6",
                    color: "#2563eb",
                    "&:hover": { bgcolor: "#eff6ff", borderColor: "#2563eb" },
                  }}
                >
                  Importer une image de cachet (depuis l'appareil)
                </Button>
                <Typography variant="caption" color="text.secondary">
                  Recommandé : image PNG avec fond transparent. L'image est stockée directement et s'affiche sur toutes vos factures et reçus sans risque de lien cassé.
                </Typography>

                <TextField
                  size="small"
                  label="Ou coller une URL d'image en ligne (Optionnel)"
                  fullWidth
                  placeholder="https://..."
                  value={tenantForm.cachetSignatureUrl.startsWith("data:") ? "(Image importée depuis l'appareil)" : tenantForm.cachetSignatureUrl}
                  disabled={tenantForm.cachetSignatureUrl.startsWith("data:")}
                  onChange={(e) => {
                    const cleaned = cleanImageUrl(e.target.value);
                    setTenantForm(prev => ({ ...prev, cachetSignatureUrl: cleaned }));
                    setImageLoadError(false);
                  }}
                  helperText={tenantForm.cachetSignatureUrl.startsWith("data:") ? "Une image de cachet a été importée directement. Cliquez sur Supprimer pour la changer." : "Lien direct vers l'image PNG/JPG"}
                />

                {tenantForm.cachetSignatureUrl && (
                  <Box sx={{ mt: 1, p: 1.5, border: "1px solid #e2e8f0", borderRadius: 2, bgcolor: "#ffffff" }}>
                    <Stack direction={{ xs: "column", sm: "row" }} alignItems="center" spacing={2} justifyContent="space-between">
                      {imageLoadError ? (
                        <Alert severity="error" sx={{ py: 0.5, px: 1, fontSize: "0.75rem", flex: 1 }}>
                          ⚠️ Impossible d'afficher cette image depuis le lien fourni (lien privé ou non-direct). Cliquez sur <strong>"Importer une image"</strong> ci-dessus pour charger votre fichier directement.
                        </Alert>
                      ) : (
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                          <img
                            src={tenantForm.cachetSignatureUrl}
                            alt="Aperçu cachet"
                            style={{ maxHeight: 65, maxWidth: 200, objectFit: "contain", border: "1px solid #f1f5f9", padding: 4, borderRadius: 4 }}
                            onError={() => setImageLoadError(true)}
                            onLoad={() => setImageLoadError(false)}
                          />
                          <Typography variant="caption" color="success.main" fontWeight={700}>
                            ✓ Cachet actif
                          </Typography>
                        </Box>
                      )}
                      <Button
                        size="small"
                        color="error"
                        variant="outlined"
                        onClick={() => {
                          setTenantForm(prev => ({ ...prev, cachetSignatureUrl: "" }));
                          setImageLoadError(false);
                        }}
                        sx={{ textTransform: "none", fontSize: "0.75rem" }}
                      >
                        Supprimer le cachet
                      </Button>
                    </Stack>
                  </Box>
                )}
              </Stack>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setSettingsOpen(false)}>Annuler</Button>
          <Button variant="contained" onClick={saveTenantSettings} sx={{ bgcolor: "#4f46e5" }}>
            Mettre à jour l'Établissement
          </Button>
        </DialogActions>
      </Dialog>

      {/* MODALE ENCAISSEMENT / REMBOURSEMENT (E13) */}
      <Dialog
        open={paymentModalOpen && !!selected}
        onClose={() => setPaymentModalOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800 }}>
          Encaisser / Rembourser — {selected?.numero}
        </DialogTitle>
        <DialogContent dividers>
          {selected && selectedPaymentSummary && (
            <Stack spacing={2} pt={0.5}>
              <Box sx={{ p: 1.5, bgcolor: "#f8fafc", borderRadius: 2, border: "1px solid #e2e8f0" }}>
                <Typography variant="caption" color="text.secondary" display="block">
                  Total TTC : <strong>{selected.totalTTC.toLocaleString("fr-FR")} Ar</strong>
                </Typography>
                <Typography variant="caption" color="#166534" display="block">
                  Net encaissé : <strong>{selectedPaymentSummary.netEncaisse.toLocaleString("fr-FR")} Ar</strong> · Reste à payer :{" "}
                  <strong>{selectedPaymentSummary.resteAPayer.toLocaleString("fr-FR")} Ar</strong>
                </Typography>
              </Box>

              <TextField
                select
                label="Type de mouvement"
                size="small"
                fullWidth
                value={paymentForm.type}
                onChange={(e) => {
                  const nextType = e.target.value as TypePaiement;
                  setPaymentForm((prev) => ({
                    ...prev,
                    type: nextType,
                    montant:
                      nextType === "remboursement"
                        ? String(selectedPaymentSummary.netEncaisse || "")
                        : String(selectedPaymentSummary.resteAPayer || ""),
                  }));
                }}
              >
                {selected.statut !== "annulee" && (
                  <MenuItem value="acompte">Acompte</MenuItem>
                )}
                {selected.statut !== "annulee" && (
                  <MenuItem value="reglement">Règlement</MenuItem>
                )}
                <MenuItem
                  value="remboursement"
                  disabled={selectedPaymentSummary.netEncaisse <= 0}
                >
                  Remboursement
                </MenuItem>
              </TextField>

              <TextField
                label="Montant (Ar)"
                type="number"
                size="small"
                fullWidth
                inputProps={{ min: 1, step: "any" }}
                value={paymentForm.montant}
                onChange={(e) =>
                  setPaymentForm((prev) => ({ ...prev, montant: e.target.value }))
                }
              />

              <Grid container spacing={1.5}>
                <Grid item xs={6}>
                  <TextField
                    select
                    label="Mode"
                    size="small"
                    fullWidth
                    value={paymentForm.modePaiement}
                    onChange={(e) =>
                      setPaymentForm((prev) => ({ ...prev, modePaiement: e.target.value }))
                    }
                  >
                    <MenuItem value="especes">Espèces</MenuItem>
                    <MenuItem value="mobile_money">Mobile Money</MenuItem>
                    <MenuItem value="virement">Virement</MenuItem>
                    <MenuItem value="carte">Carte Bancaire</MenuItem>
                    <MenuItem value="cheque">Chèque</MenuItem>
                  </TextField>
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    label="Date"
                    type="date"
                    size="small"
                    fullWidth
                    InputLabelProps={{ shrink: true }}
                    value={paymentForm.dateYMD}
                    onChange={(e) =>
                      setPaymentForm((prev) => ({ ...prev, dateYMD: e.target.value }))
                    }
                  />
                </Grid>
              </Grid>

              <TextField
                label="Référence (MVola, Bordereau, Reçu)"
                size="small"
                fullWidth
                value={paymentForm.reference}
                onChange={(e) =>
                  setPaymentForm((prev) => ({ ...prev, reference: e.target.value }))
                }
              />

              <TextField
                label="Note"
                size="small"
                fullWidth
                value={paymentForm.note}
                onChange={(e) =>
                  setPaymentForm((prev) => ({ ...prev, note: e.target.value }))
                }
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setPaymentModalOpen(false)}>Annuler</Button>
          <Button
            variant="contained"
            disabled={
              recordPaiement.isPending ||
              !Number.isFinite(Number(paymentForm.montant)) ||
              Number(paymentForm.montant) <= 0
            }
            onClick={handleSubmitPaiement}
            sx={{ bgcolor: "#4f46e5", fontWeight: 700 }}
          >
            {recordPaiement.isPending ? "Enregistrement..." : "Valider le mouvement"}
          </Button>
        </DialogActions>
      </Dialog>

      {ToastContainer}
    </Box>
  );
}
