import { Link } from "react-router-dom";

export default function PaymentCancel() {
  return (
    <div className="page-state">
      <h1>Paiement annulé</h1>
      <p>Vous avez quitté la page de paiement.</p>

      <Link to="/concerts">
        Retour aux concerts
      </Link>
    </div>
  );
}