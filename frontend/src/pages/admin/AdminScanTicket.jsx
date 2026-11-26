
import { useState, useRef, useEffect } from "react";
import { Html5QrcodeScanner } from "html5-qrcode";
import axios from "axios";
import jsPDF from "jspdf";
import QRCode from "qrcode";

export default function AdminScanTicket() {
  const [resultat, setResultat] = useState(null);
  const [chargement, setChargement] = useState(false);
  const [scannerActif, setScannerActif] = useState(false);

  const scannerRef = useRef(null);
  const verificationEnCours = useRef(false);

  const token = localStorage.getItem("concert_token");

  // Arrêter et supprimer le scanner
  const arreterScanner = async () => {
    const scanner = scannerRef.current;

    if (scanner) {
      scannerRef.current = null;

      try {
        await scanner.clear();
      } catch (error) {
        console.error("Erreur lors de l'arrêt du scanner :", error);
      }
    }

    setScannerActif(false);
  };

  // Nettoyage lorsque le composant est quitté
  useEffect(() => {
    return () => {
      const scanner = scannerRef.current;

      if (scanner) {
        scannerRef.current = null;

        scanner.clear().catch((error) => {
          console.error("Erreur de nettoyage :", error);
        });
      }
    };
  }, []);

  // Vérification du code QR par le backend
  const verifierCode = async (code) => {
    if (verificationEnCours.current) return;

    verificationEnCours.current = true;
    setChargement(true);
    setResultat(null);

    try {
      if (!token) {
        throw {
          response: {
            data: {
              valide: false,
              message: "Vous devez vous connecter en tant qu'administrateur."
            }
          }
        };
      }

      console.log("Code recherché :", code);

      const response = await axios.get(
        `http://localhost:5000/api/reservations/verifier/${encodeURIComponent(code)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      console.log("Réponse du backend :", response.data);

      setResultat(response.data);

    } catch (error) {
      console.error("Erreur backend :", error);

      setResultat(
        error.response?.data || {
          valide: false,
          message: error.message === "Network Error"
            ? "Impossible de contacter le serveur."
            : "Erreur lors de la vérification du billet."
        }
      );

    } finally {
      setChargement(false);
      verificationEnCours.current = false;
    }
  };

  // Lancement du scanner QR
  const lancerScanner = async () => {
    if (scannerRef.current || chargement) return;

    setResultat(null);

    const scanner = new Html5QrcodeScanner(
      "qr-reader",
      {
        fps: 10,
        qrbox: {
          width: 250,
          height: 250
        },
        rememberLastUsedCamera: true
      },
      false
    );

    scannerRef.current = scanner;
    setScannerActif(true);

    try {
      await scanner.render(
        async (decodedText) => {
          // Empêcher plusieurs lectures simultanées
          if (verificationEnCours.current) return;

          console.log("QR CODE SCANNÉ :", decodedText);

          // Arrêter le scanner après lecture
          await arreterScanner();

          // Nettoyage du code QR
          const code = decodedText
            .replace(/^concertia:/i, "")
            .trim()
            .toUpperCase();

          console.log("CODE ENVOYÉ AU BACKEND :", code);

          if (!code) {
            setResultat({
              valide: false,
              message: "Le QR Code est invalide."
            });
            return;
          }

          await verifierCode(code);
        },
        () => {}
      );
    } catch (error) {
      console.error("Erreur du scanner :", error);

      await arreterScanner();

      setResultat({
        valide: false,
        message: "Impossible de démarrer le scanner. Vérifiez l'accès à la caméra."
      });
    }
  };

  // Génération du PDF
  const imprimerBillet = async () => {
  const reservation = resultat?.reservation;

  if (!resultat?.valide || !reservation) return;

  try {
    // Génération du QR Code
    const qrCode = await QRCode.toDataURL(
      `concertia:${reservation.codeTicket}`,
      {
        width: 400,
        margin: 1
      }
    );

    const client = reservation.utilisateur || {};
    const concert = reservation.categorie?.concert || {};

    const places = reservation.places
      ?.map(place => place.numero || place.code || place._id)
      .join(", ") || "-";

    // Création du contenu à imprimer
    const contenu = `
      <html>
      <head>
        <title>Billet Concertia</title>

        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 30px;
            color: #333;
          }

          .billet {
            max-width: 650px;
            margin: auto;
            border: 2px solid #643796;
            border-radius: 15px;
            padding: 25px;
          }

          .header {
            background: #643796;
            color: white;
            text-align: center;
            padding: 15px;
            border-radius: 10px;
          }

          .content {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-top: 25px;
          }

          .qr {
            width: 130px;
            height: 130px;
          }

          h3 {
            color: #643796;
            border-bottom: 1px solid #ddd;
            padding-bottom: 8px;
          }

          p {
            margin: 12px 0;
          }

          .footer {
            text-align: center;
            margin-top: 30px;
            color: #643796;
          }

          @media print {
            body {
              padding: 0;
            }

            .billet {
              border: 2px solid #643796;
            }
          }
        </style>
      </head>

      <body>

        <div class="billet">

          <div class="header">
            <h1>CONCERTIA</h1>
            <p>VERIFICATION DU BILLET</p>
          </div>

          <div class="content">
            <div>
              <h2 style="color:green">Billet valide</h2>
              <p><strong>Code :</strong> ${reservation.codeTicket || "-"}</p>
              <p><strong>Statut :</strong> ${reservation.statut || "-"}</p>
            </div>

            <img class="qr" src="${qrCode}" />
          </div>

          <h3>Informations client</h3>

          <p><strong>Nom :</strong> ${client.nom || ""} ${client.prenom || ""}</p>
          <p><strong>Email :</strong> ${client.email || "-"}</p>
          <p><strong>Téléphone :</strong> ${client.telephone || "-"}</p>

          <h3>Informations réservation</h3>

          <p><strong>Quantité :</strong> ${reservation.quantite || "-"}</p>
          <p><strong>Places :</strong> ${places}</p>
          <p><strong>Déjà utilisé :</strong> ${reservation.ticketUtilise ? "Oui" : "Non"}</p>

          <h3>Informations concert</h3>

          <p><strong>Concert :</strong> ${concert.titre || "-"}</p>
          <p><strong>Catégorie :</strong> ${reservation.categorie?.nom || "-"}</p>

          <p><strong>Date :</strong>
            ${concert.date
              ? new Date(concert.date).toLocaleDateString("fr-FR")
              : "-"}
          </p>

          <div class="footer">
            <p>Concertia - Contrôle des billets</p>
          </div>

        </div>

      </body>
      </html>
    `;

    // Ouvrir une fenêtre d'impression
    const fenetre = window.open("", "_blank");

    if (!fenetre) {
      alert("Veuillez autoriser les fenêtres pop-up pour imprimer le billet.");
      return;
    }

    fenetre.document.open();
    fenetre.document.write(contenu);
    fenetre.document.close();

    // Attendre le chargement avant impression
    fenetre.onload = () => {
      fenetre.focus();
      fenetre.print();
    };

  } catch (error) {
    console.error("Erreur lors de l'impression :", error);
    alert("Impossible d'imprimer le billet.");
  }
};

  return (
    <div className="admin-scan-container">

      <h1>Scanner les billets</h1>

      <p>
        Scannez le QR Code du client pour vérifier son billet.
      </p>

      <button
        onClick={lancerScanner}
        disabled={chargement || scannerActif}
      >
        {chargement
          ? "Vérification..."
          : scannerActif
          ? "Scanner actif"
          : "Lancer le scanner"}
      </button>

      {/* Zone du scanner */}
      <div
        id="qr-reader"
        style={{
          width: "100%",
          maxWidth: "500px",
          marginTop: "20px"
        }}
      />

      {/* Chargement */}
      {chargement && (
        <p>Vérification du billet en cours...</p>
      )}

      {/* Résultat */}
      {resultat && (
        <div
          style={{
            padding: "20px",
            marginTop: "20px",
            borderRadius: "12px",
            background: resultat.valide
              ? "#fcdcfa"
              : "#fee2e2",
            color: resultat.valide
              ? "#651660"
              : "#991b1b"
          }}
        >

          <h2>
            {resultat.valide
              ? "Billet valide"
              : "Billet refusé"}
          </h2>

          <p>{resultat.message}</p>

          {/* Informations de réservation */}
          {resultat.reservation && (
            <div>

              <p>
                <strong>Code :</strong>{" "}
                {resultat.reservation.codeTicket}
              </p>

              <p>
                <strong>Client :</strong>{" "}
                {resultat.reservation.utilisateur?.nom}{" "}
                {resultat.reservation.utilisateur?.prenom}
              </p>

              <p>
                <strong>Email :</strong>{" "}
                {resultat.reservation.utilisateur?.email}
              </p>

              <p>
                <strong>Téléphone :</strong>{" "}
                {resultat.reservation.utilisateur?.telephone}
              </p>

              <p>
                <strong>Quantité :</strong>{" "}
                {resultat.reservation.quantite}
              </p>

              <p>
                <strong>Places :</strong>{" "}
                {resultat.reservation.places
                  ?.map(
                    (place) =>
                      place.numero ||
                      place.code ||
                      place._id
                  )
                  .join(", ") || "-"}
              </p>

              <p>
                <strong>Statut :</strong>{" "}
                {resultat.reservation.statut}
              </p>

              <p>
                <strong>Déjà utilisé :</strong>{" "}
                {resultat.reservation.ticketUtilise
                  ? "Oui"
                  : "Non"}
              </p>

              {resultat.reservation.dateValidation && (
                <p>
                  <strong>Date de validation :</strong>{" "}
                  {new Date(
                    resultat.reservation.dateValidation
                  ).toLocaleString("fr-FR")}
                </p>
              )}

              {/* Catégorie */}
              {resultat.reservation.categorie && (
                <p>
                  <strong>Catégorie :</strong>{" "}
                  {resultat.reservation.categorie.nom}
                </p>
              )}

              {/* Concert */}
              {resultat.reservation.categorie?.concert && (
                <div>

                  <p>
                    <strong>Concert :</strong>{" "}
                    {resultat.reservation.categorie.concert.titre}
                  </p>

                  <p>
                    <strong>Date du concert :</strong>{" "}
                    {resultat.reservation.categorie.concert.date
                      ? new Date(
                          resultat.reservation.categorie.concert.date
                        ).toLocaleDateString("fr-FR")
                      : "Non renseignée"}
                  </p>

                </div>
              )}

            </div>
          )}

          {/* Bouton PDF uniquement si le billet est valide */}
          {resultat.valide && resultat.reservation && (
            <button
  className="btn-imprimer"
  onClick={imprimerBillet}
>
  Imprimer le billet
</button>
          )}

        </div>
      )}

    </div>
  );
}
