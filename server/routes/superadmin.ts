import { Router, Response } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../firebaseAdmin';
import { requireSuperAdmin, AuthenticatedRequest } from '../middleware/auth';

const router = Router();

// ==========================================
// 1. RENOUVELER / MODIFIER SOUSCRIPTION
// ==========================================
router.post('/subscription', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { tenantId, subscription } = req.body;

  if (!tenantId || !subscription) {
    return res.status(400).json({ success: false, error: 'Champs obligatoires manquants (tenantId, subscription)' });
  }

  try {
    const cleanSub: any = { ...subscription };
    if (!cleanSub.suspendedReason) {
      cleanSub.suspendedReason = FieldValue.delete();
    }

    const pubRef = adminDb.doc(`tenants/${tenantId}/publicConfig/main`);
    const privRef = adminDb.doc(`tenants/${tenantId}/config/main`);

    await pubRef.set({ subscription: cleanSub }, { merge: true });
    await privRef.set({ subscription: cleanSub }, { merge: true });

    return res.json({ success: true, tenantId, subscription: cleanSub });
  } catch (error: any) {
    console.error('Erreur lors de la mise à jour de la souscription:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 2. MODIFIER LES MODULES D'UN TENANT
// ==========================================
router.post('/modules', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { tenantId, modules } = req.body;

  if (!tenantId || !modules) {
    return res.status(400).json({ success: false, error: 'Champs obligatoires manquants (tenantId, modules)' });
  }

  try {
    const pubRef = adminDb.doc(`tenants/${tenantId}/publicConfig/main`);
    const privRef = adminDb.doc(`tenants/${tenantId}/config/main`);

    await pubRef.set({ modules }, { merge: true });
    await privRef.set({ modules }, { merge: true });

    return res.json({ success: true, tenantId, modules });
  } catch (error: any) {
    console.error('Erreur lors de la mise à jour des modules:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// 3. SUSPENDRE / RÉACTIVER UN TENANT
// ==========================================
router.post('/suspension', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const { tenantId, currentStatus } = req.body;

  if (!tenantId) {
    return res.status(400).json({ success: false, error: 'tenantId manquant' });
  }

  try {
    const isCurrentlySuspended = currentStatus === 'suspended';
    const newStatus = isCurrentlySuspended ? 'active' : 'suspended';

    const subUpdate: any = {
      status: newStatus,
      suspendedReason: isCurrentlySuspended ? FieldValue.delete() : 'Suspension manuelle par le Super-Admin',
    };

    const pubRef = adminDb.doc(`tenants/${tenantId}/publicConfig/main`);
    const privRef = adminDb.doc(`tenants/${tenantId}/config/main`);

    await pubRef.set({ subscription: subUpdate }, { merge: true });
    await privRef.set({ subscription: subUpdate }, { merge: true });

    return res.json({ success: true, tenantId, newStatus });
  } catch (error: any) {
    console.error('Erreur lors du basculement de suspension:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
