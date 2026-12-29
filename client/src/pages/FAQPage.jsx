import { useState } from 'react';
import { ArrowRight, ChevronDown, CircleHelp, Search } from 'lucide-react';
import { Button } from '../components/Button.jsx';

const questions = [
  { question: 'What is MediSeek?', answer: 'MediSeek is a pharmacy marketplace concept for Pakistan. We’re designing a simpler way to explore medicines and local pharmacy care. The current website is an early preview.' },
  { question: 'Can I order medicine through MediSeek right now?', answer: 'Not yet. Search, pharmacy listings, ordering, and delivery are not active in this preview. No medicine availability or pharmacy stock is represented.' },
  { question: 'Are the pharmacies and products on this website real?', answer: 'No. Any sample pharmacy or product content is clearly labelled as demo content and does not represent a real business, listing, price, or availability.' },
  { question: 'How will MediSeek help me find a pharmacy?', answer: 'The planned experience will let customers search for a health product, explore pharmacy options, and review useful information. Those marketplace features are still being developed.' },
  { question: 'Can a pharmacy join MediSeek?', answer: 'We’re learning about pharmacy partner needs. Use the Contact page and choose “Pharmacy partnership” to share your interest. The form is currently a frontend preview and does not send messages.' },
  { question: 'Does MediSeek provide medical advice?', answer: 'No. MediSeek is intended to help people discover pharmacy care, not diagnose conditions or replace advice from a qualified healthcare professional.' },
  { question: 'How do I create an account?', answer: 'Choose Customer or Seller during registration. Seller pharmacy submissions begin in the pending verification queue.' },
];

export function FAQPage() {
  const [openIndex, setOpenIndex] = useState(0);
  return <main className="content-page"><section className="page-hero faq-hero"><div className="container page-hero-inner"><div><div className="eyebrow">HELP CENTRE</div><h1>Questions,<br /><em>meet clear answers.</em></h1><p>A few useful things to know as MediSeek takes shape.</p></div><div className="faq-hero-art"><span className="faq-bubble"><CircleHelp size={54} /></span><span className="faq-bubble-dot dot-a" /><span className="faq-bubble-dot dot-b" /><span className="faq-question-tag"><Search size={15} /> Here to help</span></div></div></section>
    <section className="container faq-layout"><div className="faq-sidebar"><span className="faq-sidebar-icon"><CircleHelp size={19} /></span><h2>Need a little more help?</h2><p>If your question isn’t covered here, send our team a note.</p><Button to="/contact" variant="outline">Contact us <ArrowRight size={15} /></Button></div><div className="faq-list" aria-label="Frequently asked questions">{questions.map((item, index) => <article className={`faq-item ${openIndex === index ? 'faq-open' : ''}`} key={item.question}><h2><button type="button" aria-expanded={openIndex === index} aria-controls={`faq-answer-${index}`} onClick={() => setOpenIndex(openIndex === index ? -1 : index)}><span>{item.question}</span><ChevronDown size={18} /></button></h2><div id={`faq-answer-${index}`} className="faq-answer" hidden={openIndex !== index}><p>{item.answer}</p></div></article>)}</div></section>
    <section className="faq-bottom container"><p>Still looking for something?</p><Button to="/contact" variant="text">Talk to MediSeek <ArrowRight size={15} /></Button></section></main>;
}
