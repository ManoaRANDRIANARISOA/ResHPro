import {
  Avatar,
  Box,
  Button,
  Chip,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Stack,
  TextField,
  Typography,
  Grid,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  Alert,
  Snackbar,
} from "@mui/material";
import { useMemo, useState, useEffect } from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import {
  useClients,
  useCreateClient,
  useUpdateClient,
  useDeleteClient,
  useHebergementReservations,
  useChambres,
  findPotentialDuplicateClients,
} from "@/services/api";
import { useNavigate } from "react-router-dom";
import { useTenant } from "@/contexts/TenantContext";
import { useRBAC } from "@/hooks/useRBAC";
import { Lock } from "@mui/icons-material";

export default function HebergementClients() {
  const navigate = useNavigate();
  const { tenantId } = useTenant();
  const { isDircom } = useRBAC();
  const isReadOnly = Boolean(isDircom);
  const { data: clientsData } = useClients();
  const updateClient = useUpdateClient();
  const createClient = useCreateClient();
  const deleteClient = useDeleteClient();
  const [isSubmittingNewClient, setIsSubmittingNewClient] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: "success" | "error" | "warning" | "info";
  }>({
    open: false,
    message: "",
    severity: "success",
  });
  const { data: reservationsData } = useHebergementReservations();
  const { data: chambres } = useChambres();
  const [q, setQ] = useState("");
  const [filterType, setFilterType] = useState<"all" | "hebergement">("all");
  const [newClientModalOpen, setNewClientModalOpen] = useState(false);
  const [newClientForm, setNewClientForm] = useState({
    nom: "",
    telephone: "",
    email: "",
    agenceVoyage: "",
    origine: "",
    type: "Particulier",
  });

  const { hebergementClientIds, reservationsByClientId } = useMemo(() => {
    const ids = new Set<string>();
    const map = new Map<string, typeof reservationsData extends Array<infer T> ? T[] : any[]>();
    for (const r of reservationsData || []) {
      if (r.type === "hebergement" && r.clientId) {
        ids.add(r.clientId);
      }
      if (r.clientId) {
        const listForClient = map.get(r.clientId);
        if (listForClient) listForClient.push(r);
        else map.set(r.clientId, [r]);
      }
    }
    return { hebergementClientIds: ids, reservationsByClientId: map };
  }, [reservationsData]);

  const list = useMemo(() => {
    return (clientsData || [])
      .filter((c) => (filterType === "hebergement" ? hebergementClientIds.has(c.id) : true))
      .filter(
        (c) =>
          c.nom.toLowerCase().includes(q.toLowerCase()) ||
          (c.telephone && c.telephone.includes(q)) ||
          (c.agenceVoyage && c.agenceVoyage.toLowerCase().includes(q.toLowerCase()))
      );
  }, [q, clientsData, filterType, hebergementClientIds]);

  const [selectedId, setSelectedId] = useState(list[0]?.id || "");

  // Met à jour la sélection si la liste change et que selectedId n'est plus valide
  useEffect(() => {
    if (list.length > 0 && !list.some((c) => c.id === selectedId)) {
      setSelectedId(list[0].id);
    }
  }, [list, selectedId]);

  const selected = list.find((c) => c.id === selectedId) || null;
  const history = useMemo(
    () => (selectedId ? reservationsByClientId.get(selectedId) || [] : []),
    [selectedId, reservationsByClientId]
  );

  // Form state pour l'édition dynamique
  const [formData, setFormData] = useState({
    nom: "",
    type: "",
    email: "",
    telephone: "",
    adresse: "",
    pays: "Madagascar",
    tags: "",
    reference: "",
    agenceVoyage: "",
    origine: "",
    notes: "",
  });

  // Mettre à jour le formulaire quand le client sélectionné change
  useEffect(() => {
    if (selected) {
      setFormData({
        nom: selected.nom || "",
        type: selected.type || "",
        email: selected.email || "",
        telephone: selected.telephone || "",
        adresse: selected.adresse || "",
        pays: selected.pays || "Madagascar",
        tags: selected.tags || "",
        reference: selected.reference || "",
        agenceVoyage: selected.agenceVoyage || "",
        origine: selected.origine || "",
        notes: (selected as any).notes || "",
      });
    }
  }, [selected]);

  const isDirty = useMemo(() => {
    if (!selected) return false;
    const base = {
      nom: selected.nom || "",
      type: selected.type || "",
      email: selected.email || "",
      telephone: selected.telephone || "",
      adresse: selected.adresse || "",
      pays: selected.pays || "Madagascar",
      tags: selected.tags || "",
      reference: selected.reference || "",
      agenceVoyage: selected.agenceVoyage || "",
      origine: selected.origine || "",
      notes: (selected as any).notes || "",
    };
    return JSON.stringify(formData) !== JSON.stringify(base);
  }, [formData, selected]);

  const isNameEmpty = !formData.nom.trim();

  async function handleSaveClient() {
    if (!selectedId || isReadOnly) return;
    const cleanNom = formData.nom.trim();
    if (!cleanNom) {
      setSnackbar({
        open: true,
        message: "Le champ 'Nom complet' est obligatoire. Si vous ne connaissez pas le nom, inscrivez '-' ou 'Client de passage'.",
        severity: "warning",
      });
      return;
    }
    try {
      await updateClient.mutateAsync({
        id: selectedId,
        ...formData,
        nom: cleanNom,
      });
      setSnackbar({
        open: true,
        message: `Fiche client "${cleanNom}" mise à jour avec succès.`,
        severity: "success",
      });
    } catch (e: any) {
      setSnackbar({
        open: true,
        message: e?.message || "Erreur lors de la mise à jour de la fiche client.",
        severity: "error",
      });
    }
  }

  async function handleCreateNewClient() {
    if (isReadOnly || isSubmittingNewClient) return;
    const cleanNom = newClientForm.nom.trim();
    if (!cleanNom) {
      setSnackbar({
        open: true,
        message: "Le champ 'Nom complet' est obligatoire. Si vous n'avez pas le nom, vous pouvez inscrire '-' ou 'Client de passage'.",
        severity: "warning",
      });
      return;
    }

    setIsSubmittingNewClient(true);
    try {
      const { exactMatch } = findPotentialDuplicateClients(
        {
          nom: cleanNom,
          telephone: newClientForm.telephone.trim(),
          email: newClientForm.email.trim(),
        },
        clientsData || []
      );
      if (exactMatch) {
        setSelectedId(exactMatch.id);
        setNewClientModalOpen(false);
        setNewClientForm({
          nom: "",
          telephone: "",
          email: "",
          agenceVoyage: "",
          origine: "",
          type: "Particulier",
        });
        setSnackbar({
          open: true,
          message: `Le client "${exactMatch.nom}" avec les mêmes coordonnées existe déjà. Sa fiche a été sélectionnée.`,
          severity: "info",
        });
        return;
      }

      const created = await createClient.mutateAsync({
        nom: cleanNom,
        telephone: newClientForm.telephone.trim() || undefined,
        email: newClientForm.email.trim() || undefined,
        agenceVoyage: newClientForm.agenceVoyage.trim() || undefined,
        origine: newClientForm.origine.trim() || undefined,
        type: newClientForm.type || "Particulier",
        forceCreate: true,
      });
      setNewClientModalOpen(false);
      setNewClientForm({
        nom: "",
        telephone: "",
        email: "",
        agenceVoyage: "",
        origine: "",
        type: "Particulier",
      });
      if (created?.id) {
        setSelectedId(created.id);
      }
      setSnackbar({
        open: true,
        message: `Client "${cleanNom}" créé avec succès !`,
        severity: "success",
      });
    } catch (e: any) {
      console.error("Erreur création client:", e);
      setSnackbar({
        open: true,
        message: e?.message || "Erreur lors de la création du client.",
        severity: "error",
      });
    } finally {
      setIsSubmittingNewClient(false);
    }
  }

  async function handleDeleteClient() {
    if (!selectedId || isReadOnly) return;
    try {
      const clientName = selected?.nom || "Client";
      const result = await deleteClient.mutateAsync(selectedId);
      setDeleteConfirmOpen(false);
      const remaining = (clientsData || []).filter((c) => c.id !== selectedId);
      if (remaining.length > 0) {
        setSelectedId(remaining[0].id);
      } else {
        setSelectedId("");
      }
      setSnackbar({
        open: true,
        message:
          result?.action === "archived"
            ? `Fiche client "${clientName}" archivée (historique conservé).`
            : `Fiche client "${clientName}" supprimée avec succès.`,
        severity: "success",
      });
    } catch (e: any) {
      setSnackbar({
        open: true,
        message: e?.message || "Erreur lors de la suppression du client.",
        severity: "error",
      });
    }
  }

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
        <Stack direction="row" alignItems="center" spacing={1.5}>
          <Typography variant="h4" fontWeight={800}>
            Hébergement — Clients
          </Typography>
          {isReadOnly && (
            <Chip
              icon={<Lock sx={{ fontSize: "0.95rem !important" }} />}
              label="Mode lecture seule"
              size="small"
              variant="outlined"
              sx={{ fontWeight: 600, bgcolor: "#f8fafc", color: "text.secondary" }}
            />
          )}
        </Stack>
        {!isReadOnly && (
          <Button variant="contained" onClick={() => setNewClientModalOpen(true)}>
            + Nouveau client
          </Button>
        )}
      </Stack>

      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "340px 1fr" }, gap: 2 }}>
        <Paper sx={{ p: 2, display: "flex", flexDirection: "column", height: "calc(100vh - 180px)", minHeight: 500 }}>
          <TextField
            size="small"
            placeholder="Rechercher par nom, tél, agence..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            fullWidth
            sx={{ mb: 1.5 }}
          />

          <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
            <Chip
              size="small"
              label={`Tous (${clientsData?.length || 0})`}
              color={filterType === "all" ? "primary" : "default"}
              variant={filterType === "all" ? "filled" : "outlined"}
              onClick={() => setFilterType("all")}
            />
            <Chip
              size="small"
              label={`Avec séjour (${hebergementClientIds.size})`}
              color={filterType === "hebergement" ? "primary" : "default"}
              variant={filterType === "hebergement" ? "filled" : "outlined"}
              onClick={() => setFilterType("hebergement")}
            />
          </Stack>

          <List dense sx={{ flex: 1, overflowY: "auto", pr: 0.5 }}>
            {list.length === 0 && (
              <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", py: 4 }}>
                Aucun client trouvé
              </Typography>
            )}
            {list.map((c) => {
              const hist = reservationsByClientId.get(c.id) || [];
              const last = hist[hist.length - 1];
              return (
                <ListItemButton
                  key={c.id}
                  selected={c.id === selectedId}
                  onClick={() => setSelectedId(c.id)}
                  sx={{
                    borderRadius: 1,
                    mb: 0.5,
                    border: "1px solid",
                    borderColor: c.id === selectedId ? "primary.main" : "divider",
                  }}
                >
                  <Avatar sx={{ width: 28, height: 28, mr: 1, fontSize: "0.8rem", bgcolor: c.id === selectedId ? "primary.main" : "grey.400" }}>
                    {c.nom ? c.nom[0].toUpperCase() : "?"}
                  </Avatar>
                  <ListItemText
                    primary={c.nom}
                    secondary={
                      <Stack component="span" spacing={0.2}>
                        {c.telephone && (
                          <Typography component="span" variant="caption" color="text.secondary" display="block">
                            📞 {c.telephone}
                          </Typography>
                        )}
                        {c.agenceVoyage && (
                          <Typography component="span" variant="caption" color="primary.main" display="block">
                            ✈️ {c.agenceVoyage}
                          </Typography>
                        )}
                        <Typography component="span" variant="caption" color="text.secondary" display="block">
                          Dernier séjour: {last ? format(new Date(last.dateDebut), "dd MMM yyyy", { locale: fr }) : "—"}
                        </Typography>
                      </Stack>
                    }
                    primaryTypographyProps={{ variant: "body2", fontWeight: 700 }}
                  />
                </ListItemButton>
              );
            })}
          </List>
        </Paper>

        <Paper sx={{ p: 2, overflowY: "auto", height: "calc(100vh - 180px)", minHeight: 500 }}>
          {!selected && (
            <Typography color="text.secondary" sx={{ py: 6, textAlign: "center" }}>
              Sélectionnez un client dans la liste de gauche ou créez-en un nouveau.
            </Typography>
          )}
          {selected && (
            <Stack spacing={2}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
                <Box>
                  <Typography variant="h5" fontWeight={800}>
                    {selected.nom}
                  </Typography>
                  {selected.agenceVoyage && (
                    <Chip size="small" label={`Partenaire: ${selected.agenceVoyage}`} color="primary" variant="outlined" sx={{ mt: 0.5 }} />
                  )}
                </Box>
                <Stack direction="row" spacing={1}>
                  {(() => {
                    const email = (formData?.email || "").trim();
                    const isValid = /.+@.+\..+/.test(email);
                    return (
                      <Button
                        variant="outlined"
                        component={isValid ? "a" : undefined}
                        href={isValid ? `mailto:${email}` : undefined}
                        disabled={!isValid}
                      >
                        E-mail
                      </Button>
                    );
                  })()}
                  <Button
                    variant="contained"
                    onClick={() => {
                      if (selectedId) {
                        navigate(
                          `/${tenantId}/hebergement/gestion?newReservation=1&clientId=${encodeURIComponent(selectedId)}`
                        );
                      } else {
                        navigate(`/${tenantId}/hebergement/gestion?newReservation=1`);
                      }
                    }}
                  >
                    Nouvelle réservation
                  </Button>
                </Stack>
              </Stack>

              <Divider />

              <Grid container spacing={2}>
                <Grid item xs={12} md={6}>
                  <TextField
                    size="small"
                    label="Nom complet *"
                    required
                    fullWidth
                    value={formData.nom}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, nom: e.target.value })}
                    error={isNameEmpty}
                    helperText={
                      isNameEmpty
                        ? "Champ obligatoire. Si l'identité n'est pas encore connue, indiquez '-' ou 'Client de passage'."
                        : "Nom officiel du client ou raison sociale"
                    }
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                  {isNameEmpty && !isReadOnly && (
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.8, flexWrap: "wrap", gap: 0.5 }}>
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                        Remplissage rapide si inconnu :
                      </Typography>
                      <Chip
                        label="Mettre « - »"
                        size="small"
                        variant="outlined"
                        color="warning"
                        onClick={() => setFormData({ ...formData, nom: "-" })}
                        sx={{ cursor: "pointer", height: 22, fontSize: "0.72rem", fontWeight: 700 }}
                      />
                      <Chip
                        label="Client de passage"
                        size="small"
                        variant="outlined"
                        color="primary"
                        onClick={() => setFormData({ ...formData, nom: "Client de passage" })}
                        sx={{ cursor: "pointer", height: 22, fontSize: "0.72rem", fontWeight: 700 }}
                      />
                    </Stack>
                  )}
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    size="small"
                    label="Type"
                    fullWidth
                    value={formData.type}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, type: e.target.value })}
                    placeholder="Particulier, Entreprise, VIP..."
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    size="small"
                    label="Téléphone"
                    fullWidth
                    value={formData.telephone}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, telephone: e.target.value })}
                    placeholder="034 00 000 00"
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    size="small"
                    label="E-mail"
                    fullWidth
                    value={formData.email}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="client@email.com"
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    size="small"
                    label="Agence de voyage (si partenaire)"
                    fullWidth
                    placeholder="Ex: Madagascar Travel, Lemur Tours, Booking..."
                    value={formData.agenceVoyage}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, agenceVoyage: e.target.value })}
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    size="small"
                    label="Origine (Canal de réservation)"
                    fullWidth
                    placeholder="Site web, Téléphone direct, Recommandation..."
                    value={formData.origine}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, origine: e.target.value })}
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                </Grid>
                <Grid item xs={12} md={8}>
                  <TextField
                    size="small"
                    label="Adresse"
                    fullWidth
                    value={formData.adresse}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, adresse: e.target.value })}
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                </Grid>
                <Grid item xs={12} md={4}>
                  <TextField
                    size="small"
                    label="Pays"
                    fullWidth
                    value={formData.pays}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, pays: e.target.value })}
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    size="small"
                    label="Tags"
                    fullWidth
                    placeholder="VIP, Direct, Habitué"
                    value={formData.tags}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, tags: e.target.value })}
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    size="small"
                    label="Référence"
                    fullWidth
                    placeholder="CLI-00000"
                    value={formData.reference}
                    onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, reference: e.target.value })}
                    InputProps={{
                      readOnly: isReadOnly,
                      sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                    }}
                  />
                </Grid>
              </Grid>

              <TextField
                size="small"
                label="Préférences / Notes internes"
                fullWidth
                multiline
                minRows={2}
                placeholder="Exemples: Préfère chambre calme, étage élevé, arrivée tardive..."
                value={formData.notes}
                onChange={isReadOnly ? undefined : (e) => setFormData({ ...formData, notes: e.target.value })}
                InputProps={{
                  readOnly: isReadOnly,
                  sx: isReadOnly ? { bgcolor: "#f8fafc" } : undefined,
                }}
              />

              <Stack direction="row" spacing={1} alignItems="center">
                {!isReadOnly && (
                  <Button
                    variant="contained"
                    disabled={!isDirty || isNameEmpty || updateClient.isPending}
                    onClick={handleSaveClient}
                  >
                    {updateClient.isPending ? "Sauvegarde..." : isDirty ? "Enregistrer les modifications" : "À jour"}
                  </Button>
                )}
                <Button
                  variant="outlined"
                  onClick={() => navigate(`/${tenantId}/financier?clientId=${encodeURIComponent(selectedId)}`)}
                >
                  Voir les factures
                </Button>
                {!isReadOnly && history.length === 0 && (
                  <Button
                    variant="outlined"
                    color="error"
                    size="small"
                    onClick={() => setDeleteConfirmOpen(true)}
                    sx={{ ml: "auto" }}
                  >
                    Supprimer la fiche
                  </Button>
                )}
              </Stack>

              <Divider />

              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                  <Typography fontWeight={700}>Historique des réservations</Typography>
                  <Chip
                    size="small"
                    label={`${history.length} séjour${history.length > 1 ? "s" : ""}`}
                    color="primary"
                    variant="outlined"
                  />
                </Stack>
                {history.length === 0 && (
                  <Typography variant="body2" color="text.secondary">
                    Aucune réservation enregistrée pour ce client.
                  </Typography>
                )}
                {history.length > 0 && (
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: "100px 1.2fr 130px 130px 110px",
                      py: 0.8,
                      px: 1,
                      fontWeight: 700,
                      fontSize: "0.75rem",
                      color: "text.secondary",
                      borderBottom: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    <Box>Type</Box>
                    <Box>Détails</Box>
                    <Box>Arrivée</Box>
                    <Box>Départ</Box>
                    <Box>Statut</Box>
                  </Box>
                )}
                {history.map((h) => (
                  <Box
                    key={h.id}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: "100px 1.2fr 130px 130px 110px",
                      py: 1,
                      px: 1,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      alignItems: "center",
                      "&:hover": { bgcolor: "action.hover" },
                    }}
                  >
                    <Box>
                      <Chip size="small" label={h.type} variant="outlined" />
                    </Box>
                    <Box>
                      <Typography variant="body2" fontWeight={600}>
                        {h.type === "hebergement"
                          ? (() => {
                              const ids =
                                h.chambreIds && h.chambreIds.length > 0
                                  ? h.chambreIds
                                  : h.chambreId
                                    ? [h.chambreId]
                                    : [];
                              const matching = (chambres || []).filter((c) => ids.includes(c.id));
                              return matching.length > 0
                                ? matching.map((c) => c.numero).join(", ")
                                : ids.length > 0
                                  ? ids.join(", ")
                                  : "Hébergement";
                            })()
                          : h.type === "restaurant"
                            ? `Table ${h.tableId}`
                            : "Autre"}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="body2">{format(new Date(h.dateDebut), "dd/MM/yyyy", { locale: fr })}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="body2">
                        {h.dateFin ? format(new Date(h.dateFin), "dd/MM/yyyy", { locale: fr }) : "-"}
                      </Typography>
                    </Box>
                    <Box>
                      <Chip
                        size="small"
                        label={h.statut}
                        color={h.statut === "terminee" ? "success" : h.statut === "arrivee" ? "primary" : "default"}
                      />
                    </Box>
                  </Box>
                ))}
              </Box>
            </Stack>
          )}
        </Paper>
      </Box>

      {/* Modal Création Client Rapide */}
      {!isReadOnly && (
        <Dialog open={newClientModalOpen} onClose={() => setNewClientModalOpen(false)} maxWidth="xs" fullWidth>
          <DialogTitle fontWeight={800}>Ajouter un nouveau client</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField
                size="small"
                label="Nom complet *"
                required
                fullWidth
                value={newClientForm.nom}
                onChange={(e) => setNewClientForm({ ...newClientForm, nom: e.target.value })}
                error={newClientForm.nom !== "" && !newClientForm.nom.trim()}
                helperText={
                  newClientForm.nom !== "" && !newClientForm.nom.trim()
                    ? "Ce champ ne peut pas être composé uniquement d'espaces."
                    : "Obligatoire. Si non connu, indiquez '-' ou 'Client de passage'."
                }
                autoFocus
              />
              {(() => {
                const { exactMatch, homonyms } = findPotentialDuplicateClients(
                  {
                    nom: newClientForm.nom,
                    telephone: newClientForm.telephone,
                    email: newClientForm.email,
                  },
                  clientsData || []
                );
                if (exactMatch) {
                  return (
                    <Alert
                      severity="warning"
                      action={
                        <Button
                          size="small"
                          color="inherit"
                          onClick={() => {
                            setSelectedId(exactMatch.id);
                            setNewClientModalOpen(false);
                          }}
                        >
                          Ouvrir
                        </Button>
                      }
                    >
                      Doublon exact détecté ({exactMatch.nom}
                      {exactMatch.telephone ? ` · ${exactMatch.telephone}` : ""}).
                    </Alert>
                  );
                }
                if (homonyms.length > 0) {
                  return (
                    <Alert severity="info">
                      <Typography variant="caption" sx={{ display: "block", fontWeight: 700, mb: 0.5 }}>
                        {homonyms.length} homonyme(s) existant(s) :
                      </Typography>
                      <Stack spacing={0.5}>
                        {homonyms.slice(0, 3).map((h) => (
                          <Stack key={h.id} direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                            <Typography variant="caption">
                              {h.nom} {h.telephone ? `(${h.telephone})` : "(sans tél.)"}
                            </Typography>
                            <Button
                              size="small"
                              onClick={() => {
                                setSelectedId(h.id);
                                setNewClientModalOpen(false);
                              }}
                            >
                              Sélectionner
                            </Button>
                          </Stack>
                        ))}
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                        Vous pouvez tout de même créer un client homonyme distinct.
                      </Typography>
                    </Alert>
                  );
                }
                return null;
              })()}
              <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap", gap: 0.5 }}>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                  Remplissage rapide si inconnu :
                </Typography>
                <Chip
                  label="Mettre « - »"
                  size="small"
                  variant="outlined"
                  color="warning"
                  onClick={() => setNewClientForm({ ...newClientForm, nom: "-" })}
                  sx={{ cursor: "pointer", height: 22, fontSize: "0.7rem", fontWeight: 700 }}
                />
                <Chip
                  label="Client de passage"
                  size="small"
                  variant="outlined"
                  color="primary"
                  onClick={() => setNewClientForm({ ...newClientForm, nom: "Client de passage" })}
                  sx={{ cursor: "pointer", height: 22, fontSize: "0.7rem", fontWeight: 700 }}
                />
              </Stack>
              <TextField
                size="small"
                label="Numéro de téléphone"
                fullWidth
                value={newClientForm.telephone}
                onChange={(e) => setNewClientForm({ ...newClientForm, telephone: e.target.value })}
                placeholder="034 00 000 00"
              />
              <TextField
                size="small"
                label="E-mail"
                fullWidth
                value={newClientForm.email}
                onChange={(e) => setNewClientForm({ ...newClientForm, email: e.target.value })}
              />
              <TextField
                size="small"
                label="Agence de voyage (si partenaire)"
                fullWidth
                value={newClientForm.agenceVoyage}
                onChange={(e) => setNewClientForm({ ...newClientForm, agenceVoyage: e.target.value })}
                placeholder="Ex: Booking, Agence A..."
              />
              <TextField
                size="small"
                label="Origine (Canal)"
                fullWidth
                value={newClientForm.origine}
                onChange={(e) => setNewClientForm({ ...newClientForm, origine: e.target.value })}
                placeholder="Site web, Téléphone..."
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setNewClientModalOpen(false)}>Annuler</Button>
            <Button
              variant="contained"
              disabled={!newClientForm.nom.trim() || isSubmittingNewClient || createClient.isPending}
              onClick={handleCreateNewClient}
            >
              {isSubmittingNewClient || createClient.isPending ? "Création..." : "Créer le client"}
            </Button>
          </DialogActions>
        </Dialog>
      )}

      {/* Modal Confirmation Suppression Client */}
      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle fontWeight={800} color="error.main">
          Supprimer la fiche client ?
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            Êtes-vous sûr de vouloir supprimer définitivement le client <strong>{selected?.nom}</strong> ?
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
            Si ce client possède des réservations ou des factures, sa fiche sera archivée pour préserver l'historique comptable ; sinon elle sera supprimée définitivement.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmOpen(false)}>Annuler</Button>
          <Button
            variant="contained"
            color="error"
            disabled={deleteClient.isPending}
            onClick={handleDeleteClient}
          >
            {deleteClient.isPending ? "Suppression..." : "Confirmer la suppression"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Notification Toast */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert
          onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
          severity={snackbar.severity}
          variant="filled"
          sx={{ width: "100%", boxShadow: 3 }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
