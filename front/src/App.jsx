import { useState } from "react"
import axios from "axios"

const API_BASE = "http://localhost:3000"

export default function App() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    quantity: "",
    productType: "",
    standing: "",
    deliveryType: "",
    boxPersonalization: false,
    messageCard: false,
    comment: "",
  })

  // ✅ On stocke séparément la quote et le statut d’email
  const [quote, setQuote] = useState(null)
  const [mail, setMail] = useState(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  const update = (key, value) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError("")
    setQuote(null)
    setMail(null)

    // ✅ Ajout email dans les champs obligatoires
    if (
      !form.name ||
      !form.email ||
      !form.quantity ||
      !form.productType ||
      !form.standing ||
      !form.deliveryType
    ) {
      setError("Merci de compléter tous les champs obligatoires.")
      return
    }

    const payload = {
      name: form.name,
      email: form.email,
      phone: form.phone,

      quantity: Number(form.quantity),
      productType: form.productType,
      standing: form.standing,
      deliveryType: form.deliveryType,
      bottlesPerBox: 1,
      options: {
        boxPersonalization: form.boxPersonalization,
        messageCard: form.messageCard,
      },
      comment: form.comment,
    }

    try {
      setLoading(true)
      const res = await axios.post(`${API_BASE}/api/quote`, payload)

      // ✅ IMPORTANT: le back renvoie { quote, mail }
      setQuote(res.data.quote)
      setMail(res.data.mail)
    } catch (err) {
      setError(
        err?.response?.data?.details?.join(" ") ||
          err?.response?.data?.message ||
          "Erreur lors du calcul du devis."
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 overflow-y-auto">
      <div className="flex min-h-screen items-start justify-center px-4 py-8">
        <div className="relative w-full max-w-2xl bg-white px-6 py-8 shadow-lg sm:px-8">
          {/* Close */}
          <button
            type="button"
            aria-label="Fermer"
            className="absolute right-4 top-4 text-xl text-black/60 hover:text-black"
          >
            ×
          </button>

          {/* Title */}
          <h1 className="text-center font-serif text-2xl font-semibold text-black sm:text-3xl">
            Estimation de coffrets cadeaux B2B
          </h1>

          <p className="mx-auto mt-3 max-w-xl text-center text-sm text-black/60">
            Obtenez une estimation instantanée incluant les remises sur volume.
          </p>

          {/* FORM */}
          <form onSubmit={handleSubmit} className="mx-auto mt-8 w-full space-y-6">
            {/* CONTACT */}
            <fieldset className="space-y-4">
              <legend className="text-sm font-semibold text-black">
                Vos coordonnées
              </legend>

              <Field label="Prénom et nom *">
                <input
                  required
                  className="input"
                  value={form.name}
                  onChange={(e) => update("name", e.target.value)}
                />
              </Field>

              <Field label="Email professionnel *">
                <input
                  type="email"
                  required
                  className="input"
                  value={form.email}
                  onChange={(e) => update("email", e.target.value)}
                />
              </Field>

              <Field label="Téléphone professionnel">
                <input
                  className="input"
                  value={form.phone}
                  onChange={(e) => update("phone", e.target.value)}
                />
              </Field>
            </fieldset>

            {/* DEVIS */}
            <fieldset className="space-y-4">
              <legend className="text-sm font-semibold text-black">
                Détails du devis
              </legend>

              <Field label="Nombre de coffrets *">
                <input
                  type="number"
                  min={1}
                  required
                  className="input"
                  value={form.quantity}
                  onChange={(e) => update("quantity", e.target.value)}
                />
              </Field>

              <Field label="Type de produit *">
                <select
                  required
                  className="select"
                  value={form.productType}
                  onChange={(e) => update("productType", e.target.value)}
                >
                  <option value="">Sélectionner</option>
                  <option value="vin">Vin</option>
                  <option value="champagne">Champagne</option>
                  <option value="sans_alcool">Sans alcool</option>
                  <option value="biere">Bière</option>
                  <option value="huile_olive">Huile d’olive</option>
                  <option value="autres">Autres</option>
                </select>
              </Field>

              <Field label="Standing de la cuvée *">
                <select
                  required
                  className="select"
                  value={form.standing}
                  onChange={(e) => update("standing", e.target.value)}
                >
                  <option value="">Sélectionner</option>
                  <option value="accessible">Accessible</option>
                  <option value="best_seller">Best seller</option>
                  <option value="premium">Premium</option>
                </select>
              </Field>

              <Field label="Type de livraison *">
                <select
                  required
                  className="select"
                  value={form.deliveryType}
                  onChange={(e) => update("deliveryType", e.target.value)}
                >
                  <option value="">Sélectionner</option>
                  <option value="groupee">Groupée (une seule adresse)</option>
                  <option value="individuelle">
                    Individuelle (plusieurs adresses)
                  </option>
                </select>
              </Field>
            </fieldset>

            {/* OPTIONS */}
            <fieldset className="space-y-3 rounded border border-black/10 p-4">
              <legend className="text-sm font-semibold text-black">Options</legend>

              <Checkbox
                label="Personnalisation du coffret"
                checked={form.boxPersonalization}
                onChange={(v) => update("boxPersonalization", v)}
              />

              <Checkbox
                label="Carte avec message personnalisé"
                checked={form.messageCard}
                onChange={(v) => update("messageCard", v)}
              />
            </fieldset>

            {/* COMMENT */}
            <Field label="Commentaires (facultatif)">
              <textarea
                rows={4}
                className="textarea"
                value={form.comment}
                onChange={(e) => update("comment", e.target.value)}
              />
            </Field>

            {/* ERROR */}
            {error && (
              <div className="rounded border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            {/* SUBMIT */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-black py-3 text-sm font-semibold tracking-[0.2em] text-white hover:bg-black/90 disabled:opacity-50"
            >
              {loading ? "CALCUL EN COURS…" : "OBTENIR MON ESTIMATION"}
            </button>
          </form>

          {/* RESULT */}
          {quote && (
            <div className="mt-6 rounded border border-black/10 bg-black/[0.02] p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm uppercase tracking-widest text-black/50">
                    Estimation
                  </p>

                  <p className="mt-2 text-2xl font-semibold text-black">
                    {quote.prices.totalPrice} {quote.currency}
                  </p>

                  <p className="mt-1 text-sm text-black/60">
                    {quote.prices.unitPrice} {quote.currency} / coffret
                  </p>
                </div>

                {/* ✅ Badge email */}
                {mail?.sent ? (
                  <span className="inline-flex items-center rounded-full border border-green-200 bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                    Email envoyé
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-black/10 bg-white px-3 py-1 text-xs font-semibold text-black/60">
                    Email non envoyé
                  </span>
                )}
              </div>

              <p className="mt-3 text-sm text-black/70">{quote.leadMessage}</p>

              {/* ✅ Détails email */}
              {mail?.sent && (
                <p className="mt-2 text-sm text-green-700">
                  Devis PDF envoyé à <span className="font-medium">{mail.to}</span>
                </p>
              )}

              {mail && !mail.sent && (
                <p className="mt-2 text-sm text-orange-700">
                  Email non envoyé{" "}
                  <span className="font-medium">
                    ({mail.reason || mail.message || "—"})
                  </span>
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ------------------ */
/* UI Helpers */
/* ------------------ */

function Field({ label, children }) {
  return (
    <div className="space-y-1">
      <label className="block text-sm text-black/70">{label}</label>
      {children}
    </div>
  )
}

function Checkbox({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm text-black/80">
      <input
        type="checkbox"
        className="h-4 w-4 accent-black"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  )
}
