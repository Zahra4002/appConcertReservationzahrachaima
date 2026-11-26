
import { useState } from "react";
import { Html5QrcodeScanner } from "html5-qrcode";
import axios from "axios";

export default function AdminScanTicket() {
  const [resultat, setResultat] = useState(null);
  const [chargement, setChargement] = useState(false);

  const token = localStorage.getItem("concert_token");

  // Vérification du code QR par le backend
  const verifierCode = async (code) => {
    setChargement(true);
    setResultat(null);

    console.log("Code recherché :", code);

    try {
      const response = await axios.get(
        `http://localhost:5000/api/reservations/verifier/${encodeURIComponent(code)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      console.log("Réponse du backend :", response.data);

      setResultat(response.data);
    } catch (error) {
      console.error("Erreur backend :", error.response?.status);
      console.error("Message backend :", error.response?.data);
      console.error("Erreur complète :", error);

      setResultat(
        error.response?.data || {
          valide: false,
          message: "Erreur de vérification du billet.",
        }
      );
    } finally {
      setChargement(false);
    }
  };

  // Lancement du scanner QR
  const lancerScanner = () => {
    setResultat(null);

    const scanner = new Html5QrcodeScanner(
      "qr-reader",
      {
        fps: 10,
        qrbox: { width: 250, height: 250 },
        rememberLastUsedCamera: true,
      },
      false
    );

    scanner.render(
      (decodedText) => {
        scanner.clear();

        console.log("QR CODE SCANNÉ :", decodedText);

        // Nettoyage du code QR
        const code = decodedText
          .replace(/^concertia:/i, "")
          .trim()
          .toUpperCase();

        console.log("CODE ENVOYÉ AU BACKEND :", code);

        verifierCode(code);
      },
      () => {}
    );
  };

  return (
    <div className="admin-scan-container">
      <h1>Scanner les billets</h1>

      <p>
        Scannez le QR Code du client pour vérifier son billet.
      </p>

      <button
        onClick={lancerScanner}
        disabled={chargement}
      >
        {chargement
          ? "Vérification..."
          : "Lancer le scanner"}
      </button>

      {/* Zone du scanner */}
      <div
        id="qr-reader"
        style={{
          width: "100%",
          maxWidth: "500px",
          marginTop: "20px",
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
              ? "#dcfce7"
              : "#fee2e2",
            color: resultat.valide
              ? "#166534"
              : "#991b1b",
          }}
        >
          <h2>
            {resultat.valide
              ? "Billet valide"
              : "Billet refusé"}
          </h2>

          <p>{resultat.message}</p>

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
                  .join(", ")}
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

              {/* Catégorie du billet */}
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
                        ).toLocaleString("fr-FR")
                      : "Non renseignée"}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
