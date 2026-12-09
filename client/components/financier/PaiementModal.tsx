import React, { useEffect, useState } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { Facture, TypePaiement, isProformaDocument } from "@shared/api";
import { toHotelYMD } from "@shared/hotelDates";
import { FacturePaymentSummary, PaiementInput } from "@shared/domain/paiements";

export interface PaymentModalFormState {
  type: TypePaiement;
  montant: string;
  modePaiement: string;
  dateYMD: string;
  reference: string;
  note: string;
}

/**
 * Prépare l'état initial du formulaire d'encaissement / remboursement (M13).
 */
export function buildInitialPaymentFormState(
  facture: Facture,
  summary: FacturePaymentSummary,
  defaultDateYMD = toHotelYMD(new Date())
): PaymentModalFormState {
  const defaultType: TypePaiement =
    facture.statut === "annulee"
      ? "remboursement"
      : isProformaDocument(facture)
        ? "acompte"
        : summary.resteAPayer > 0
          ? "reglement"
          : "remboursement";

  const defaultAmount =
    defaultType === "remboursement"
      ? summary.netEncaisse
      : summary.resteAPayer > 0
        ? summary.resteAPayer
        : facture.totalTTC;

  return {
    type: defaultType,
    montant: defaultAmount > 0 ? String(defaultAmount) : "",
    modePaiement: facture.modePaiement || "especes",
    dateYMD: defaultDateYMD,
    reference: "",
    note: "",
  };
}

interface PaiementModalProps {
  open: boolean;
  facture: Facture | null;
  summary: FacturePaymentSummary | null;
  isPending: boolean;
  onClose: () => void;
  onSubmit: (payload: PaiementInput) => Promise<void>;
}

export function PaiementModal({
  open,
  facture,
  summary,
  isPending,
  onClose,
  onSubmit,
}: PaiementModalProps) {
  const [form, setForm] = useState<PaymentModalFormState>({
    type: "reglement",
    montant: "",
    modePaiement: "especes",
    dateYMD: toHotelYMD(new Date()),
    reference: "",
    note: "",
  });

  useEffect(() => {
    if (open && facture && summary) {
      setForm(buildInitialPaymentFormState(facture, summary));
    }
  }, [open, facture, summary]);

  const numericAmount = Number(form.montant);
  const canSubmit =
    Boolean(facture && summary) &&
    !isPending &&
    Number.isFinite(numericAmount) &&
    numericAmount > 0;

  async function handleConfirm() {
    if (!facture || !canSubmit) return;
    await onSubmit({
      factureId: facture.id,
      factureNumero: facture.numero,
      reservationId: facture.reservationId,
      clientId: facture.clientId,
      clientNom: facture.clientNom,
      type: form.type,
      montant: numericAmount,
      modePaiement: form.modePaiement,
      datePaiement: form.dateYMD,
      reference: form.reference.trim() || undefined,
      note: form.note.trim() || undefined,
    });
  }

  return (
    <Dialog open={open && Boolean(facture)} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 800 }}>
        Encaisser / Rembourser — {facture?.numero}
      </DialogTitle>
      <DialogContent dividers>
        {facture && summary && (
          <Stack spacing={2} pt={0.5}>
            <Box
              sx={{
                p: 1.5,
                bgcolor: "#f8fafc",
                borderRadius: 2,
                border: "1px solid #e2e8f0",
              }}
            >
              <Typography variant="caption" color="text.secondary" display="block">
                Total TTC : <strong>{facture.totalTTC.toLocaleString("fr-FR")} Ar</strong>
              </Typography>
              <Typography variant="caption" color="#166534" display="block">
                Net encaissé :{" "}
                <strong>{summary.netEncaisse.toLocaleString("fr-FR")} Ar</strong> · Reste à payer :{" "}
                <strong>{summary.resteAPayer.toLocaleString("fr-FR")} Ar</strong>
              </Typography>
            </Box>

            <TextField
              select
              label="Type de mouvement"
              size="small"
              fullWidth
              value={form.type}
              onChange={(e) => {
                const nextType = e.target.value as TypePaiement;
                setForm((prev) => ({
                  ...prev,
                  type: nextType,
                  montant:
                    nextType === "remboursement"
                      ? String(summary.netEncaisse || "")
                      : String(summary.resteAPayer || ""),
                }));
              }}
            >
              {facture.statut !== "annulee" && (
                <MenuItem value="acompte">Acompte</MenuItem>
              )}
              {facture.statut !== "annulee" && (
                <MenuItem value="reglement">Règlement</MenuItem>
              )}
              <MenuItem value="remboursement" disabled={summary.netEncaisse <= 0}>
                Remboursement
              </MenuItem>
            </TextField>

            <TextField
              label="Montant (Ar)"
              type="number"
              size="small"
              fullWidth
              inputProps={{ min: 1, step: "any" }}
              value={form.montant}
              onChange={(e) => setForm((prev) => ({ ...prev, montant: e.target.value }))}
            />

            <Grid container spacing={1.5}>
              <Grid item xs={6}>
                <TextField
                  select
                  label="Mode"
                  size="small"
                  fullWidth
                  value={form.modePaiement}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, modePaiement: e.target.value }))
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
                  value={form.dateYMD}
                  onChange={(e) => setForm((prev) => ({ ...prev, dateYMD: e.target.value }))}
                />
              </Grid>
            </Grid>

            <TextField
              label="Référence (MVola, Bordereau, Reçu)"
              size="small"
              fullWidth
              value={form.reference}
              onChange={(e) => setForm((prev) => ({ ...prev, reference: e.target.value }))}
            />

            <TextField
              label="Note"
              size="small"
              fullWidth
              value={form.note}
              onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
            />
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ p: 2 }}>
        <Button onClick={onClose}>Annuler</Button>
        <Button
          variant="contained"
          disabled={!canSubmit}
          onClick={handleConfirm}
          sx={{ bgcolor: "#4f46e5", fontWeight: 700 }}
        >
          {isPending ? "Enregistrement..." : "Valider le mouvement"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
