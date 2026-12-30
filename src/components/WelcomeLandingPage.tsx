import { useState } from 'react';
import {
  Menu,
  X,
  ChevronDown,
  Globe,
  Phone,
  ArrowRight,
  GraduationCap,
  Users,
  Briefcase,
  Handshake,
  CheckCircle2,
  Sparkles,
  Star,
} from 'lucide-react';

interface WelcomeLandingPageProps {
  onStartPractice: () => void;
}

const navMenus = [
  { label: 'For Learners', dropdown: true },
  { label: 'Partnerships', dropdown: true },
  { label: 'Support', dropdown: true },
  { label: 'Blog', dropdown: false },
];

const featureCards = [
  {
    icon: GraduationCap,
    title: 'For Test Takers',
    desc: 'Practice with complete TPO 1-75 tests and build real exam confidence.',
  },
  {
    icon: Users,
    title: 'For Institutions',
    desc: 'Effective TOEIC education solutions to help students achieve their goals.',
  },
  {
    icon: Briefcase,
    title: 'For Teachers',
    desc: 'Comprehensive teaching resources and analytical tools for effective instruction.',
  },
  {
    icon: Handshake,
    title: 'For Advisors',
    desc: 'All-in-one TOEIC learning support tools for study abroad preparation.',
  },
];

const footerColumns = [
  {
    title: 'TOEIC Tests',
    links: ['TOEIC iBT', 'Reading', 'Listening', 'Speaking', 'Writing'],
  },
  {
    title: 'For Test Takers',
    links: ['TPO Practice Tests', 'Question Types', 'Specialized Training', 'Test History'],
  },
  {
    title: 'For Organizations',
    links: ['Institution Solutions', 'Teaching Resources', 'Advisor Tools', 'Analytics'],
  },
  {
    title: 'About',
    links: ['Our Mission', 'Contact Us', 'Terms of Service', 'Privacy Policy'],
  },
];

export function WelcomeLandingPage({ onStartPractice }: WelcomeLandingPageProps) {
  const [showBanner, setShowBanner] = useState(true);

  return (
    <div className="min-h-screen bg-[#faf8f0]">
      {/* Top Bar */}
      <header className="bg-[#1a4731] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between h-14">
          <button className="p-2 lg:hidden" aria-label="Menu">
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-1.5">
            <span className="text-yellow-400 text-xl" style={{ fontWeight: 700 }}>*</span>
            <span className="text-white text-xl tracking-tight" style={{ fontWeight: 700 }}>
              toeic
            </span>
          </div>

          <div className="flex items-center gap-4">
            <button className="hidden sm:flex items-center gap-1.5 text-sm text-white/90 hover:text-white">
              <Phone className="w-4 h-4" />
              Contact
            </button>
            <button className="flex items-center gap-1 text-sm text-white/90 hover:text-white">
              <Globe className="w-4 h-4" />
              <span className="hidden sm:inline">US</span>
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Bar */}
      <nav className="bg-white border-b-[3px] border-[#1a6b3c] sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between gap-2 h-12">
            <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
              <button
                onClick={onStartPractice}
                className="px-4 py-2 text-sm text-[#1a6b3c] hover:bg-[#e8f5e9] rounded-lg transition-colors whitespace-nowrap"
                style={{ fontWeight: 700 }}
              >
                TOEIC
              </button>
              {navMenus.map((item) => (
                <button
                  key={item.label}
                  className="px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap"
                >
                  {item.label}
                  {item.dropdown && <ChevronDown className="w-3 h-3" />}
                </button>
              ))}
            </div>
            <button
              onClick={onStartPractice}
              className="hidden md:flex items-center gap-1.5 px-5 py-2 bg-[#c8a415] hover:bg-[#b8940f] text-white rounded-lg transition-all shadow-sm hover:shadow-md text-sm shrink-0"
              style={{ fontWeight: 600 }}
            >
              TOEIC Prep
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </nav>

      {/* Announcement Banner */}
      {showBanner && (
        <div className="bg-[#1a4731] text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between py-3">
            <div className="flex items-center gap-2 flex-1 justify-center">
              <Sparkles className="w-4 h-4 text-yellow-300 shrink-0" />
              <button
                onClick={onStartPractice}
                className="text-sm text-white underline underline-offset-2 hover:text-yellow-200 transition-colors"
              >
                <span className="hidden md:inline">Platform updates coming January 2026 ✨</span>
                <span className="md:hidden">Updates Jan 2026 ✨</span>{' '}
                learn more
              </button>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </div>
            <button
              onClick={() => setShowBanner(false)}
              className="p-1 hover:bg-white/10 rounded transition-colors ml-4 shrink-0"
              aria-label="Close banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 md:py-24">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
          {/* Left Content */}
          <div>
            <div className="flex items-center gap-2 mb-6">
              <span className="text-[#1b5e20] text-3xl" style={{ fontWeight: 800 }}>*</span>
              <span className="text-[#1b5e20] text-3xl tracking-tight" style={{ fontWeight: 300 }}>
                toeic
              </span>
              <span className="text-[#1b5e20] text-xs align-super">®</span>
            </div>

            <h1
              className="text-4xl md:text-5xl text-[#2e2e2e] mb-6"
              style={{ fontWeight: 300, lineHeight: 1.2 }}
            >
              Master English
              <br />
              and unlock global opportunities
            </h1>

            <p
              className="text-[#1b5e20] mb-8 max-w-md text-sm md:text-base"
              style={{ fontWeight: 500, lineHeight: 1.6 }}
            >
              The TOEIC test is more than an exam — it's your gateway to international success.
              From top university admissions to global career advancement and cross-cultural
              connections, your TOEIC score validates your English proficiency on the world stage.
            </p>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={onStartPractice}
                className="px-6 py-3 bg-[#c8a415] hover:bg-[#b8940f] text-white rounded-lg transition-all shadow-md hover:shadow-lg text-sm flex items-center justify-center gap-2"
                style={{ fontWeight: 600 }}
              >
                TOEIC Prep
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={onStartPractice}
                className="px-6 py-3 bg-transparent border border-[#1a6b3c] text-[#1a6b3c] hover:bg-[#e8f5e9] rounded-lg transition-all text-sm"
                style={{ fontWeight: 600 }}
              >
                IELTS Prep
              </button>
            </div>

            <p className="text-xs md:text-sm text-gray-500 mt-6">
              Recognized in 160+ countries worldwide. Comprehensive practice platform for real exam
              preparation.
            </p>
          </div>

          {/* Right Image */}
          <div className="relative">
            <div className="rounded-2xl overflow-hidden shadow-2xl">
              <img
                loading="lazy"
                src="https://images.unsplash.com/photo-1758691737246-95bf8f09a997?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxidXNpbmVzcyUyMHBlb3BsZSUyMG1lZXRpbmclMjBvZmZpY2UlMjBsYXB0b3B8ZW58MXx8fHwxNzczNjI1NzkwfDA&ixlib=rb-4.1.0&q=80&w=1080&utm_source=figma&utm_medium=referral"
                alt="Business professionals communicating"
                referrerPolicy="no-referrer"
                className="w-full h-[280px] md:h-[420px] object-cover"
              />
            </div>
            {/* Decorative Diamonds */}
            <div className="absolute -top-4 -right-4 w-16 h-16 bg-[#c8a415]/20 rounded-lg rotate-45 hidden md:block" />
            <div className="absolute -bottom-3 -right-3 w-10 h-10 bg-[#1b5e20]/15 rounded-lg rotate-45 hidden md:block" />
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="bg-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-12">
            <h2 className="text-3xl text-[#2e2e2e] mb-3" style={{ fontWeight: 300 }}>
              Why TOEIC Tests?
            </h2>
            <p className="text-gray-500 max-w-2xl mx-auto text-sm">
              The TOEIC program is the global standard for assessing English-language proficiency
              needed in academic and professional settings.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {featureCards.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="text-center p-6">
                <div className="w-16 h-16 bg-[#e6f4ea] rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Icon className="w-8 h-8 text-[#1a6b3c]" />
                </div>
                <h3 className="text-lg text-[#2e2e2e] mb-2" style={{ fontWeight: 600 }}>
                  {title}
                </h3>
                <p className="text-sm text-gray-500">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Practice CTA */}
      <section className="py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="bg-[#1a6b3c] rounded-2xl p-8 md:p-12 text-white relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/3" />
            <div className="absolute bottom-0 left-0 w-48 h-48 bg-white/5 rounded-full translate-y-1/3 -translate-x-1/4" />
            <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-8">
              <div>
                <div className="inline-flex items-center gap-1.5 bg-white/15 px-3 py-1 rounded-full text-xs mb-3 border border-white/20">
                  <Star className="w-3 h-3 fill-white" /> RECOMMENDED
                </div>
                <h2 className="text-2xl md:text-3xl text-white mb-3" style={{ fontWeight: 600 }}>
                  Ready for the real thing?
                </h2>
                <p className="text-green-200 max-w-lg text-sm">
                  Full-length diagnostic test with all 4 sections. Get your band score estimate in
                  one sitting.
                </p>
                <div className="flex flex-wrap gap-4 mt-4">
                  {[
                    { icon: GraduationCap, text: 'TPO 1-75 practice tests' },
                    { icon: CheckCircle2, text: 'All 4 sections included' },
                  ].map(({ icon: Icon, text }) => (
                    <div key={text} className="flex items-center gap-2 text-green-100 text-sm">
                      <Icon className="w-4 h-4" />
                      <span>{text}</span>
                    </div>
                  ))}
                </div>
              </div>
              <button
                onClick={onStartPractice}
                className="px-8 py-4 bg-[#c8a415] hover:bg-[#b8940f] text-white rounded-xl transition-all shadow-lg hover:shadow-xl flex items-center gap-2 shrink-0"
                style={{ fontWeight: 700 }}
              >
                Start Full Test
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#2e2e2e] text-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-8">
            {footerColumns.map((col) => (
              <div key={col.title}>
                <h4 className="text-white mb-4" style={{ fontWeight: 600 }}>
                  {col.title}
                </h4>
                <ul className="space-y-2">
                  {col.links.map((link) => (
                    <li key={link}>
                      <button
                        onClick={onStartPractice}
                        className="text-sm text-gray-400 hover:text-white transition-colors"
                      >
                        {link}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="border-t border-gray-700 pt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-1.5">
              <span className="text-yellow-400 text-lg" style={{ fontWeight: 700 }}>*</span>
              <span className="text-white text-lg tracking-tight" style={{ fontWeight: 700 }}>
                toeic
              </span>
            </div>
            <p className="text-xs text-gray-500">
              © 2026 AllMyExam. All rights reserved. TOEIC is a registered trademark of ETS.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
