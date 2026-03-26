"use client"

import { Formik, Form, Field, ErrorMessage } from 'formik';
import * as Yup from 'yup';
import toast from 'react-hot-toast';
import { useRouter } from 'next/navigation'
import { Mail, User, Lock, ShieldCheck } from 'lucide-react'; // Import des icônes

export default function RegisterForm() {
  const router = useRouter();

  const registerSchema = Yup.object().shape({
    email: Yup.string().email('Email invalide').required('Requis'),
    username: Yup.string().min(3, 'Minimum 3 caractères').required('Requis'),
    password: Yup.string().min(8, 'Trop court (8 min)')
                 .matches(/[a-z]/, 'Manque une minuscule')
                 .matches(/[A-Z]/, 'Manque une majuscule')
                 .matches(/[0-9]/, 'Manque un chiffre')
                 .required('Requis'),
    confirmPassword: Yup.string()
                 .oneOf([Yup.ref('password'), null], 'Passwords différents')
                 .required('Confirmation requise'),
  });

  const handleSubmit = async (values, { setSubmitting }) => {
    try {
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        toast.success(data?.message || "Inscription réussie. Vérifie ton email.");
        router.push("/signin");
      } else {
        toast.error(data?.error || 'Erreur lors de la création du profil');
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Formik
      initialValues={{ email: '', username: '', password: '', confirmPassword: '' }}
      validationSchema={registerSchema}
      onSubmit={handleSubmit}
    >
      {({ isSubmitting }) => (
        <Form className='space-y-4 flex flex-col w-full'>
          
          {/* EMAIL */}
          <div className='relative group'>
            <div className='flex items-center gap-2 mb-1 ml-1'>
              <Mail size={12} className="text-cyan-500/70" />
              <label className='text-[9px] uppercase tracking-[0.2em] text-cyan-500/50'>Neural_Email</label>
            </div>
            <Field name="email" type="email" placeholder="AGENT@NETWORK.COM"
              className="w-full rounded-lg bg-black/40 border border-white/10 p-3 text-cyan-100 font-mono text-sm focus:outline-none focus:border-cyan-500/50 focus:ring-2 focus:ring-cyan-500/20 transition-all placeholder:text-slate-500"
            />
            <ErrorMessage name="email" component="div" className="text-red-500 text-[9px] uppercase italic mt-1" />
          </div>

          {/* USERNAME */}
          <div className='relative group'>
            <div className='flex items-center gap-2 mb-1 ml-1'>
              <User size={12} className="text-cyan-500/70" />
              <label className='text-[9px] uppercase tracking-[0.2em] text-cyan-500/50'>Identifiant_Agent</label>
            </div>
            <Field name="username" placeholder="YOUR_USERNAME"
              className="w-full rounded-lg bg-black/40 border border-white/10 p-3 text-cyan-100 font-mono text-sm focus:outline-none focus:border-cyan-500/50 focus:ring-2 focus:ring-cyan-500/20 transition-all placeholder:text-slate-500"
            />
            <ErrorMessage name="username" component="div" className="text-red-500 text-[9px] uppercase italic mt-1" />
          </div>

          {/* PASSWORD */}
          <div className='relative group'>
            <div className='flex items-center gap-2 mb-1 ml-1'>
              <Lock size={12} className="text-cyan-500/70" />
              <label className='text-[9px] uppercase tracking-[0.2em] text-cyan-500/50'>Code_Secret</label>
            </div>
            <Field name="password" type="password" placeholder="••••••••"
              className="w-full rounded-lg bg-black/40 border border-white/10 p-3 text-cyan-100 font-mono text-sm focus:outline-none focus:border-cyan-500/50 focus:ring-2 focus:ring-cyan-500/20 transition-all placeholder:text-slate-500"
            />
            <ErrorMessage name="password" component="div" className="text-red-500 text-[9px] uppercase italic mt-1" />
          </div>

          {/* CONFIRM PASSWORD */}
          <div className='relative group'>
            <div className='flex items-center gap-2 mb-1 ml-1'>
              <ShieldCheck size={12} className="text-cyan-500/70" />
              <label className='text-[9px] uppercase tracking-[0.2em] text-cyan-500/50'>Validation_Code</label>
            </div>
            <Field name="confirmPassword" type="password" placeholder="••••••••"
              className="w-full rounded-lg bg-black/40 border border-white/10 p-3 text-cyan-100 font-mono text-sm focus:outline-none focus:border-cyan-500/50 focus:ring-2 focus:ring-cyan-500/20 transition-all placeholder:text-slate-500"
            />
            <ErrorMessage name="confirmPassword" component="div" className="text-red-500 text-[9px] uppercase italic mt-1" />
          </div>

          {/* BUTTON */}
          <button 
            type="submit" 
            disabled={isSubmitting} 
            className="relative group overflow-hidden rounded-lg bg-cyan-600/10 border border-cyan-500/50 py-3 mt-4 text-cyan-300 font-bold uppercase tracking-[0.28em] text-xs hover:bg-cyan-500 hover:text-black transition-all duration-300 disabled:opacity-50"
          >
            <span className='relative z-10 font-black italic'>
              {isSubmitting ? "INITIALISATION..." : "REGISTER"}
            </span>
            <div className="absolute inset-0 w-1/2 h-full bg-white/10 skew-x-[-25deg] -translate-x-full group-hover:translate-x-[250%] transition-transform duration-700" />
          </button>

        </Form>
      )}
    </Formik>
  );
}
