import { afterEach, describe, expect, it, vi } from "vitest";
import {
  escapeHtml,
  exportToCSV,
  exportToPDF,
  formatCsvCell,
  printBulletinPaiePro,
  printFacturePro,
  printLivreDePaie,
  printPlanningHebdo,
  sanitizeImageUrl,
} from "./export";

describe("client/lib/export — Sécurisation HTML & CSV (E01, M12)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("escapeHtml échappe &, <, >, \", ' et gère null/undefined", () => {
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
    expect(escapeHtml(`<script>alert("xss")</script> & 'b'`)).toBe(
      "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;b&#39;"
    );
  });

  it("sanitizeImageUrl n'accepte que http(s), chemin relatif simple ou data:image raster base64", () => {
    expect(sanitizeImageUrl("https://cdn.example.com/logo.png")).toBe(
      "https://cdn.example.com/logo.png"
    );
    expect(sanitizeImageUrl("http://localhost:8080/assets/cachet.jpg")).toBe(
      "http://localhost:8080/assets/cachet.jpg"
    );
    expect(sanitizeImageUrl("/images/logo.webp")).toBe("/images/logo.webp");
    expect(sanitizeImageUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==")).toBe(
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=="
    );

    expect(sanitizeImageUrl("javascript:alert(1)")).toBe("");
    expect(sanitizeImageUrl("vbscript:msgbox(1)")).toBe("");
    expect(sanitizeImageUrl("data:text/html,<script>alert(1)</script>")).toBe("");
    expect(sanitizeImageUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe("");
    expect(sanitizeImageUrl("//evil.example.com/payload.png")).toBe("");
    expect(sanitizeImageUrl('https://ok.com/a.png" onerror="alert(1)')).toBe("");
  });

  it("formatCsvCell neutralise les formules tableur sur textes/en-têtes tout en préservant les nombres négatifs (M12)", () => {
    expect(formatCsvCell(-5000)).toBe("-5000");
    expect(formatCsvCell(1250.5)).toBe("1250.5");

    expect(formatCsvCell("=1+1")).toBe("'=1+1");
    expect(formatCsvCell("+CMD|' /C calc'!A0")).toBe("'+CMD|' /C calc'!A0");
    expect(formatCsvCell("-1+1")).toBe("'-1+1");
    expect(formatCsvCell("@SUM(1+1)")).toBe("'@SUM(1+1)");
    expect(formatCsvCell("  =HYPERLINK(\"http://evil\")")).toBe(
      "\"'  =HYPERLINK(\"\"http://evil\"\")\""
    );
    expect(formatCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(formatCsvCell("\r=1+1")).toBe("\"'\\r=1+1\"".replace("\\r", "\r"));
    expect(formatCsvCell("Ligne 1;\nLigne 2")).toBe("\"Ligne 1;\nLigne 2\"");
  });

  it("exportToCSV assainit les en-têtes ET toutes les cellules dans le CSV généré", () => {
    let capturedCsv = "";
    const fakeLink = { href: "", download: "", click: vi.fn() };

    vi.stubGlobal(
      "Blob",
      class FakeBlob {
        constructor(parts: any[]) {
          capturedCsv = String(parts[0]);
        }
      }
    );
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:test"),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal("document", {
      createElement: vi.fn(() => fakeLink),
    });

    exportToCSV(
      [
        {
          "=InjectionHeader": "=cmd|'/C calc'!A0",
          Montant: -12000,
          Note: 'A; "B"\r\nC',
        },
      ],
      "test-export"
    );

    expect(fakeLink.click).toHaveBeenCalledTimes(1);
    expect(fakeLink.download).toBe("test-export.csv");
    const withoutBom = capturedCsv.replace(/^\ufeff/, "");
    expect(withoutBom).toContain("'=InjectionHeader,Montant,Note");
    expect(withoutBom).toContain("'=cmd|'/C calc'!A0,-12000,\"A; \"\"B\"\"\r\nC\"");
  });

  it("échappe tout balisage injecté et neutralise les URLs d'images dangereuses dans les impressions HTML (E01)", () => {
    const writtenHtml: string[] = [];
    const fakeWin = {
      document: {
        write: vi.fn((html: string) => writtenHtml.push(html)),
        close: vi.fn(),
      },
      focus: vi.fn(),
      print: vi.fn(),
      onload: null as any,
    };
    vi.stubGlobal("window", {
      open: vi.fn(() => fakeWin),
    });

    exportToPDF(
      '<img src=x onerror="alert(1)">',
      [{ "=Col": "<b>Malicieux</b>", Montant: 100 }],
      "liste",
      "<script>tenant</script>"
    );

    printFacturePro(
      {
        id: "f1",
        numero: "RESI-2026-0001",
        typeDocument: "facture",
        date: "2026-05-10T00:00:00.000Z",
        clientNom: '<script>alert("client")</script>',
        source: "Hebergement",
        notes: '"><svg onload=alert(1)>',
        lignes: [
          {
            description: "<b>Chambre</b>",
            qte: 1,
            pu: 100000,
            noteSpeciale: "<script>note</script>",
          },
        ],
        totalTTC: 100000,
        statut: "emise",
      },
      {
        nom: 'Hotel <script>alert(1)</script>',
        logoUrl: "javascript:alert(1)",
        cachetSignatureUrl: "data:image/svg+xml;base64,PHN2Zz4=",
      }
    );

    printBulletinPaiePro(
      {
        id: "b1",
        numero: "BP-2026-01",
        employeId: "e1",
        employeNom: "<script>emp</script>",
        employeMatricule: "M01",
        poste: "<b>Chef</b>",
        departement: "cuisine",
        periode: "2026-05",
        dateEmission: "2026-05-30T00:00:00.000Z",
        heuresNormales: 173.33,
        salaireBase: 500000,
        primes: [{ nom: "<img src=x onerror=alert(1)>", montant: 10000 }],
        totalPrimes: 10000,
        salaireBrut: 510000,
        cotisationsSalariales: [],
        totalCotisationsSalariales: 0,
        irsa: 0,
        avancesDeduites: 0,
        totalRetenues: 0,
        salaireNet: 510000,
        modePaiement: "especes",
        statut: "paye",
      } as any,
      {
        nom: "Hotel Test",
        logoUrl: "data:text/html,<script>1</script>",
      }
    );

    printLivreDePaie("2026-05", [
      {
        id: "b1",
        numero: "BP-1",
        employeNom: "<script>livre</script>",
        poste: "Serveur",
        salaireBase: 300000,
        salaireBrut: 300000,
        totalCotisationsSalariales: 0,
        irsa: 0,
        avancesDeduites: 0,
        salaireNet: 300000,
        modePaiement: "especes",
        statut: "paye",
      } as any,
    ]);

    printPlanningHebdo(
      "2026-05-04",
      [
        {
          id: "s1",
          employeId: "e1",
          date: "2026-05-04",
          type: "travail",
          heureDebut: "08:00",
          heureFin: "16:00",
          posteAffecte: "<script>salle</script>",
          tache: "<b>Service</b>",
        } as any,
      ],
      [{ id: "e1", nom: "<script>Nom</script>", prenom: "Jean", poste: "Chef", statut: "actif" } as any]
    );

    expect(writtenHtml).toHaveLength(5);
    for (const html of writtenHtml) {
      expect(html).not.toContain("<script>alert");
      expect(html).not.toContain("<script>tenant");
      expect(html).not.toContain("<script>note");
      expect(html).not.toContain("<script>emp");
      expect(html).not.toContain("<script>livre");
      expect(html).not.toContain("<script>salle");
      expect(html).not.toContain("<script>Nom");
      expect(html).not.toContain("javascript:alert(1)");
      expect(html).not.toContain("data:image/svg+xml");
      expect(html).not.toContain("data:text/html");
      expect(html).not.toContain("<svg onload");
    }
    expect(writtenHtml[1]).toContain("&lt;script&gt;alert(&quot;client&quot;)&lt;/script&gt;");
  });

  it("printBulletinPaiePro (E16, §10.6) : affiche les montants HS persistés et conserve 0 h explicite", () => {
    const writtenHtml: string[] = [];
    vi.stubGlobal("window", {
      open: () => ({
        document: {
          write: (html: string) => writtenHtml.push(html),
          close: vi.fn(),
        },
        focus: vi.fn(),
        print: vi.fn(),
      }),
    });

    printBulletinPaiePro(
      {
        id: "2026-12_e1",
        numero: "PAY-202612-001",
        employeId: "e1",
        employeNom: "RAZAFY Jean",
        employeMatricule: "EMP-001",
        poste: "Serveur",
        departement: "restaurant",
        periode: "2026-12",
        dateEmission: "2026-12-31T00:00:00.000Z",
        heuresNormales: 0,
        hasPointagesSurPeriode: true,
        heuresSup25: 8,
        heuresSup50: 2,
        heuresSup100: 0,
        tauxHoraireApplique: 2000,
        salaireBase: 173330,
        montantHeuresSup: 26000,
        montantHeuresSup25: 20000,
        montantHeuresSup50: 6000,
        montantHeuresSup100: 0,
        primes: [],
        totalPrimes: 0,
        avantagesEnNature: 0,
        salaireBrut: 199330,
        cotisationsSalariales: [],
        totalCotisationsSalariales: 0,
        irsa: 0,
        avancesDeduites: 0,
        retenuesAbsences: 0,
        autresRetenues: 0,
        totalRetenues: 0,
        salaireNet: 199330,
        modePaiement: "especes",
        statut: "brouillon",
      },
      { nom: "Hotel Test" }
    );

    expect(writtenHtml).toHaveLength(1);
    const html = writtenHtml[0];
    // Conserve 0 h explicite (jamais remplacé par 173.33 h)
    expect(html).toContain(">0 h<");
    expect(html).not.toContain("173.33 h");
    // Affiche strictement les tranches HS persistées (tauxHoraireApplique: 2000 -> 20 000 / 6 000)
    expect(html).toContain((20000).toLocaleString("fr-FR"));
    expect(html).toContain((6000).toLocaleString("fr-FR"));
  });
});
