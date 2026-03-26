"use client"

import { Formik, Form, Field, ErrorMessage } from 'formik';
import * as Yup from 'yup';
import { signIn } from 'next-auth/react';
import { useEffect } from 'react';
import toast from 'react-hot-toast';
import { useRouter, useSearchParams } from 'next/navigation';
// Importation des icônes
import { Mail, Lock } from 'lucide-react';

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const verified = searchParams.get("verified");
    const reason = searchParams.get("reason");

    if (verified === "1") {
      toast.success("Email vérifié. Tu peux te connecter.");
      return;
    }

    if (verified === "0") {
      if (reason === "token_invalid") {
        toast.error("Lien de vérification invalide ou expiré.");
      } else if (reason === "token_missing") {
        toast.error("Token de vérification manquant.");
      } else {
        toast.error("La vérification email a échoué.");
      }
    }
  }, [searchParams]);

  const loginSchema = Yup.object().shape({
    email: Yup.string().email('Email invalide').required('Champ requis'),
    password: Yup.string().required('Mot de passe requis'),
  });

  const handleSubmit = async (values, { setSubmitting, setFieldError }) => {
    const { email, password } = values;
    const login = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    if (login?.ok) {
      toast.success("Synchronisation neurale réussie");
      router.push("/");
    } else {
      const errorMessage = login?.error || "IDENTIFIANTS_ERRONÉS";
      toast.error(errorMessage);
      setFieldError("server", errorMessage);
    }
    setSubmitting(false);
  };

  return (
    <Formik
      initialValues={{ email: '', password: '' }}
      validationSchema={loginSchema}
      onSubmit={handleSubmit}
    >
      {({ isSubmitting, errors }) => (
        <Form className='space-y-5 flex flex-col w-full'>
          
          {errors.server && (
            <div className="text-red-500 text-[10px] font-bold tracking-tighter bg-red-500/10 p-2 border-l-2 border-red-500 animate-shake uppercase">
              Erreur: {errors.server}
            </div>
          )}

          {/* EMAIL */}
          <div className='relative group'>
            <div className='flex items-center gap-2 mb-1 ml-1'>
              <Mail size={12} className="text-cyan-500/70" />
              <label className='text-[9px] uppercase tracking-[0.3em] text-cyan-500/50'>Identifiant_Email</label>
            </div>
            <Field
              name="email" 
              type="email" 
              placeholder="COMMANDER@NETWORK.COM"
              className="w-full rounded-lg bg-black/40 border border-white/10 p-3 text-cyan-100 font-mono text-sm focus:outline-none focus:border-cyan-500/50 focus:ring-2 focus:ring-cyan-500/20 transition-all placeholder:text-slate-500"
            />
            <ErrorMessage name="email" component="div" className="text-red-600 text-[10px] mt-1 font-mono uppercase italic" />
          </div>

          {/* MOT DE PASSE */}
          <div className='relative group'>
            <div className='flex items-center gap-2 mb-1 ml-1'>
              <Lock size={12} className="text-cyan-500/70" />
              <label className='text-[9px] uppercase tracking-[0.3em] text-cyan-500/50'>Mot_de_passe</label>
            </div>
            <Field
              name="password" 
              type="password" 
              placeholder="••••••••" 
              className="w-full rounded-lg bg-black/40 border border-white/10 p-3 text-cyan-100 font-mono text-sm focus:outline-none focus:border-cyan-500/50 focus:ring-2 focus:ring-cyan-500/20 transition-all placeholder:text-slate-500"
            />
            <ErrorMessage name="password" component="div" className="text-red-600 text-[10px] mt-1 font-mono uppercase italic" />
          </div>

          {/* BOUTON LIAISON */}
          <button
            type="submit"
            disabled={isSubmitting}
            className='relative group overflow-hidden rounded-lg bg-cyan-600/10 border border-cyan-500/50 py-3 text-cyan-300 font-bold uppercase tracking-[0.28em] text-xs hover:bg-cyan-500 hover:text-black transition-all duration-300 disabled:opacity-50'
          >
            <span className='relative z-10 font-black italic'>
              {isSubmitting ? "Initialisation..." : "Établir Liaison"}
            </span>
            {/* Effet de scan au survol */}
            <div className="absolute inset-0 w-1/2 h-full bg-white/10 skew-x-[-25deg] -translate-x-full group-hover:translate-x-[250%] transition-transform duration-700" />
          </button>

        </Form>
      )}
    </Formik>
  );
}
