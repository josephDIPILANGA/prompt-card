import Stripe from "stripe";

// On vérifie que la clé secrète est présente dans les variables d'environnement
if (!process.env.STRIPE_SECRET_KEY) {
  throw new Error("STRIPE_SECRET_KEY is missing in .env");
}

// On initialise l'instance Stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: "2023-10-16", // Utilise la version stable la plus récente
  typescript: true,
});

export default stripe;
