import { useState } from 'react';
import { ArrowRight, CheckCircle2, HeartPulse, Mail, MapPin, MessageCircle, Phone, Send } from 'lucide-react';
import { Button } from '../components/Button.jsx';

const initialForm = { name: '', email: '', topic: '', message: '' };

export function ContactPage() {
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState({});
  const [sent, setSent] = useState(false);
  const update = (event) => {
    setForm({ ...form, [event.target.name]: event.target.value });
    setErrors({ ...errors, [event.target.name]: '' });
    setSent(false);
  };
  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!form.name.trim()) next.name = 'Please enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) next.email = 'Enter a valid email address.';
    if (!form.topic) next.topic = 'Choose a topic so we can direct your message.';
    if (form.message.trim().length < 10) next.message = 'Add a little more detail (at least 10 characters).';
    setErrors(next);
    if (!Object.keys(next).length) setSent(true);
  };
  return <main className="content-page"><section className="page-hero compact-page-hero"><div className="container page-hero-inner"><div><div className="eyebrow">CONTACT MEDISEEK</div><h1>We’re here to<br /><em>listen and help.</em></h1><p>Questions, ideas, or interested in working together? Send us a note.</p></div><div className="page-hero-art contact-art"><span className="contact-art-icon"><MessageCircle size={42} /></span><span className="contact-note note-one"><Mail size={17} /> We read every message</span><span className="contact-note note-two"><HeartPulse size={17} /> Care starts with listening</span></div></div></section>
    <section className="container contact-layout"><div className="contact-details"><div className="eyebrow">GET IN TOUCH</div><h2>How can we help?</h2><p>Our team is shaping the early MediSeek experience. Reach out and we’ll point you in the right direction.</p><div className="contact-detail"><span><Mail size={18} /></span><div><b>Email us</b><a href="mailto:hello@mediseek.pk">hello@mediseek.pk</a><small>Placeholder contact address</small></div></div><div className="contact-detail"><span><Phone size={18} /></span><div><b>Call us</b><a href="tel:+920000000000">+92 (000) 000 0000</a><small>Placeholder contact number</small></div></div><div className="contact-detail"><span><MapPin size={18} /></span><div><b>Where we’re focused</b><span>Communities across Pakistan</span><small>Operating address not published</small></div></div><div className="contact-aside"><CheckCircle2 size={18} /><span><b>Partnership enquiry?</b><small>Select “Pharmacy partnership” in the form and tell us a little about your pharmacy.</small></span></div></div>
      <form className="contact-form" onSubmit={submit} noValidate><div className="form-heading"><div><div className="eyebrow">SEND A MESSAGE</div><h2>Tell us what’s on your mind.</h2></div><span><Send size={18} /></span></div>
        <label htmlFor="contact-name">Your name</label><input id="contact-name" name="name" autoComplete="name" value={form.name} onChange={update} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'error-name' : undefined} placeholder="e.g. Ayesha Khan" />{errors.name && <small className="field-error" id="error-name">{errors.name}</small>}
        <label htmlFor="contact-email">Email address</label><input id="contact-email" name="email" type="email" autoComplete="email" value={form.email} onChange={update} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'error-email' : undefined} placeholder="you@example.com" />{errors.email && <small className="field-error" id="error-email">{errors.email}</small>}
        <label htmlFor="contact-topic">What’s this about?</label><select id="contact-topic" name="topic" value={form.topic} onChange={update} aria-invalid={Boolean(errors.topic)}><option value="">Choose a topic</option><option>General question</option><option>Pharmacy partnership</option><option>Feedback or suggestion</option><option>Something else</option></select>{errors.topic && <small className="field-error">{errors.topic}</small>}
        <label htmlFor="contact-message">Your message</label><textarea id="contact-message" name="message" rows="5" value={form.message} onChange={update} aria-invalid={Boolean(errors.message)} aria-describedby={errors.message ? 'error-message' : undefined} placeholder="Share a few details so we can help..." />{errors.message && <small className="field-error" id="error-message">{errors.message}</small>}
        {sent && <p className="form-success" role="status"><CheckCircle2 size={17} /> Thanks, {form.name}. Your message is validated and ready. Sending is not connected yet.</p>}
        <Button type="submit">Review message <Send size={15} /></Button><p className="form-disclaimer">This is a frontend preview. Messages are not sent or stored.</p>
      </form>
    </section><section className="contact-faq container"><p>Looking for a quick answer?</p><Button to="/faq" variant="text">Browse FAQs <ArrowRight size={16} /></Button></section>
  </main>;
}
