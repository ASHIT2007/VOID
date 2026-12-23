import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import VoidWordmark from '@/components/VoidWordmark';
import styles from './terms.module.css';

export const metadata: Metadata = {
  title: 'Terms & Conditions — VOID',
  description:
    'Terms and conditions governing your access to and use of VOID, the multi-model AI assistant and bring-your-own-key workspace.',
};

interface TocSection {
  id: string;
  number: string;
  title: string;
}

const SECTIONS: TocSection[] = [
  { id: 'acceptance', number: '01', title: 'Acceptance of Terms' },
  { id: 'service', number: '02', title: 'About the VOID Service' },
  { id: 'accounts', number: '03', title: 'Accounts, Eligibility & Security' },
  { id: 'byok', number: '04', title: 'Bring-Your-Own-Key & Providers' },
  { id: 'acceptable-use', number: '05', title: 'Acceptable Use' },
  { id: 'ai-outputs', number: '06', title: 'AI-Generated Outputs & Responsibility' },
  { id: 'sandbox', number: '07', title: 'Browser Sandbox & Local Workspace' },
  { id: 'privacy', number: '08', title: 'Privacy, Data & Encrypted Credentials' },
  { id: 'ip', number: '09', title: 'Intellectual Property' },
  { id: 'availability', number: '10', title: 'Service Availability & Changes' },
  { id: 'disclaimers', number: '11', title: 'Disclaimers & Limitation of Liability' },
  { id: 'termination', number: '12', title: 'Termination & Account Deletion' },
  { id: 'governing', number: '13', title: 'Governing Terms & Updates' },
];

export default function TermsPage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brandLink} aria-label="VOID home">
            <Image
              src="/void%20logo%20white.png"
              alt=""
              width={24}
              height={24}
              priority
              className={styles.brandLogo}
            />
            <VoidWordmark tone="white" width={78} decorative />
          </Link>

          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={14} className={styles.backArrow} aria-hidden="true" />
            <span>Back to sign in</span>
          </Link>
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.layout}>
          <aside className={styles.tocSidebar} aria-label="Section navigation">
            <div className={styles.tocSticky}>
              <p className={styles.tocLabel}>On this page</p>
              <nav aria-label="Table of contents">
                <ol className={styles.tocList}>
                  {SECTIONS.map((section) => (
                    <li key={section.id} className={styles.tocItem}>
                      <a href={`#${section.id}`} className={styles.tocLink}>
                        <span className={styles.tocNumber}>{section.number}</span>
                        <span>{section.title}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            </div>
          </aside>

          <div className={styles.documentColumn}>
            <header className={styles.hero}>
              <p className={styles.eyebrow}>Legal</p>
              <h1 className={styles.title}>Terms &amp; Conditions</h1>
              <p className={styles.meta}>
                Effective Date: December 23, 2026 &middot; Last Updated: December 23, 2026
              </p>
              <p className={styles.lead}>
                These Terms &amp; Conditions govern your access to and use of VOID, a multi-model
                AI assistant and Bring-Your-Own-Key workspace. Please read them carefully before
                creating an account, connecting third-party provider credentials, or using the
                workspace.
              </p>
            </header>

            <nav className={styles.tocMobile} aria-label="Table of contents">
              <p className={styles.tocLabel}>Jump to section</p>
              <div className={styles.tocPills}>
                {SECTIONS.map((section) => (
                  <a key={section.id} href={`#${section.id}`} className={styles.tocPill}>
                    <span className={styles.tocPillNumber}>{section.number}</span>
                    <span>{section.title}</span>
                  </a>
                ))}
              </div>
            </nav>

            <article className={styles.card} aria-label="Terms and Conditions document">
              <section id="acceptance" className={styles.section} aria-labelledby="heading-acceptance">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>01</span>
                  <h2 id="heading-acceptance" className={styles.sectionHeading}>
                    Acceptance of Terms
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  By accessing, registering for, or using VOID (the &ldquo;Service&rdquo;), you
                  agree to be bound by these Terms &amp; Conditions (these &ldquo;Terms&rdquo;).
                  If you are using the Service on behalf of an organization or team, you confirm
                  that you have the authority to accept these Terms on its behalf.
                </p>
                <p className={styles.paragraph}>
                  If you do not agree with any part of these Terms, you must discontinue use of
                  the Service and refrain from creating an account or submitting credentials.
                </p>
              </section>

              <section id="service" className={styles.section} aria-labelledby="heading-service">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>02</span>
                  <h2 id="heading-service" className={styles.sectionHeading}>
                    About the VOID Service
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  VOID is a unified AI workspace designed to bring multiple models, research tools,
                  and creative workflows together in a single interface. Depending on your
                  configuration and connected providers, features may include:
                </p>
                <ul className={styles.list}>
                  <li>
                    Streaming multi-model chat with configurable routing modes (Auto, Fast, Deep,
                    and Manual) and multi-agent orchestration across specialist roles.
                  </li>
                  <li>
                    Web, news, image, and academic research tools with inline source citations.
                  </li>
                  <li>
                    Visual and artifact generation, including diagrams, mind maps, interactive
                    charts, presentations, posters, standalone HTML/CSS/JavaScript and Three.js
                    previews, and downloadable <code className={styles.inlineCode}>.docx</code>,{' '}
                    <code className={styles.inlineCode}>.xlsx</code>,{' '}
                    <code className={styles.inlineCode}>.pptx</code>, and{' '}
                    <code className={styles.inlineCode}>.pdf</code> files.
                  </li>
                  <li>
                    Multilingual voice conversations powered by your configured speech-to-text and
                    text-to-speech providers.
                  </li>
                  <li>
                    A local-first browser workspace featuring an isolated Python (Pyodide) and
                    JavaScript (QuickJS) execution sandbox, generated file management, local memory
                    controls, and usage tracking.
                  </li>
                </ul>
              </section>

              <section id="accounts" className={styles.section} aria-labelledby="heading-accounts">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>03</span>
                  <h2 id="heading-accounts" className={styles.sectionHeading}>
                    Accounts, Eligibility &amp; Security
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  You must be at least 13 years old (or the minimum age required in your
                  jurisdiction to consent to digital services) to create an account or use VOID.
                  Where required by law, users under the age of majority must have permission from
                  a parent or legal guardian.
                </p>
                <p className={styles.paragraph}>
                  Authentication is powered by Supabase and may support email and password sign-in,
                  password recovery, OAuth providers (such as Google or GitHub), and optional phone
                  SMS one-time passcode verification where enabled. You are responsible for:
                </p>
                <ul className={styles.list}>
                  <li>Providing accurate account information and keeping it up to date.</li>
                  <li>
                    Safeguarding your sign-in credentials, OAuth sessions, and any device used to
                    access your account.
                  </li>
                  <li>
                    All activity that occurs under your account, including API calls routed
                    through your connected provider keys.
                  </li>
                </ul>
              </section>

              <section id="byok" className={styles.section} aria-labelledby="heading-byok">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>04</span>
                  <h2 id="heading-byok" className={styles.sectionHeading}>
                    Bring-Your-Own-Key (BYOK) &amp; Third-Party Providers
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  VOID operates on a Bring-Your-Own-Key model. You may connect API keys for
                  supported third-party AI, voice, image, or search providers (including custom
                  OpenAI-compatible endpoints) to power requests inside your workspace.
                </p>
                <ul className={styles.list}>
                  <li>
                    <span className={styles.strong}>Direct billing &amp; quotas:</span> Any token
                    fees, rate limits, usage caps, or overage charges incurred through your API keys
                    are billed directly by your chosen provider. VOID does not resell third-party
                    API quotas or add token markups.
                  </li>
                  <li>
                    <span className={styles.strong}>Third-party terms:</span> Your prompts,
                    attachments, and audio submitted to an external provider are also subject to
                    that provider&rsquo;s own terms of service, acceptable use policies, and
                    privacy practices.
                  </li>
                  <li>
                    <span className={styles.strong}>Key hygiene:</span> You are responsible for
                    managing key scopes, rotating compromised keys, setting spend limits with your
                    providers, and removing keys you no longer wish to use in VOID.
                  </li>
                  <li>
                    <span className={styles.strong}>Usage estimates:</span> Token counts and
                    cost figures displayed in VOID&rsquo;s Usage view are informational estimates
                    and do not replace official invoices from your providers.
                  </li>
                </ul>
                <p className={styles.callout}>
                  Third-party providers operate independently of VOID. We are not responsible for
                  outages, model deprecations, policy changes, or billing disputes originating from
                  external API providers.
                </p>
              </section>

              <section
                id="acceptable-use"
                className={styles.section}
                aria-labelledby="heading-acceptable-use"
              >
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>05</span>
                  <h2 id="heading-acceptable-use" className={styles.sectionHeading}>
                    Acceptable Use
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  You agree to use VOID lawfully and respectfully. You must not use the Service to:
                </p>
                <ul className={styles.list}>
                  <li>
                    Violate any applicable law, regulation, court order, or third-party rights,
                    including intellectual property, privacy, or publicity rights.
                  </li>
                  <li>
                    Probe, bypass, disrupt, or attack VOID&rsquo;s infrastructure, authentication,
                    encryption controls, rate limits, or other users&rsquo; accounts.
                  </li>
                  <li>
                    Generate, distribute, or facilitate malware, unauthorized network exploitation,
                    phishing, fraud, harassment, or harmful content prohibited by law or your
                    connected AI providers&rsquo; policies.
                  </li>
                  <li>
                    Submit another person&rsquo;s API keys, credentials, or confidential data
                    without authorization.
                  </li>
                  <li>
                    Use automated scripts or excessive request patterns that degrade Service
                    stability or availability for other users.
                  </li>
                </ul>
              </section>

              <section id="ai-outputs" className={styles.section} aria-labelledby="heading-ai-outputs">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>06</span>
                  <h2 id="heading-ai-outputs" className={styles.sectionHeading}>
                    AI-Generated Outputs &amp; Responsibility
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  Outputs generated through VOID—including text, research summaries, citations,
                  code, charts, diagrams, presentations, images, voice responses, and exported
                  documents—are produced by probabilistic AI models and automated tools. They may
                  be incomplete, outdated, inaccurate, biased, or non-unique.
                </p>
                <p className={styles.paragraph}>
                  You are solely responsible for reviewing, validating, and deciding how to rely
                  on or distribute any output before acting on it. VOID outputs do not constitute
                  legal, medical, financial, tax, engineering, or other licensed professional
                  advice, and should not be treated as a substitute for qualified human judgment.
                </p>
              </section>

              <section id="sandbox" className={styles.section} aria-labelledby="heading-sandbox">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>07</span>
                  <h2 id="heading-sandbox" className={styles.sectionHeading}>
                    Browser Sandbox, Local Workspace &amp; Downloads
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  VOID includes a local-first workspace that executes Python (Pyodide) and
                  JavaScript (QuickJS) inside an isolated browser environment with no direct host
                  filesystem access, and generates downloadable files locally on your device.
                </p>
                <ul className={styles.list}>
                  <li>
                    <span className={styles.strong}>Review before running elsewhere:</span> You
                    are responsible for inspecting any code, HTML artifacts, scripts, or exported
                    documents before executing, deploying, or sharing them outside the sandbox.
                  </li>
                  <li>
                    <span className={styles.strong}>Browser storage risks:</span> Workspace memory,
                    pins, files, and local preferences stored in your browser (such as IndexedDB
                    or local storage) may be cleared if you erase site data, switch browsers, use
                    private browsing, or reset your device. You are responsible for backing up
                    anything you need to keep.
                  </li>
                  <li>
                    <span className={styles.strong}>Device limits:</span> Sandbox execution and
                    document rendering depend on your browser&rsquo;s capabilities and available
                    memory and may enforce execution timeouts or resource limits.
                  </li>
                </ul>
              </section>

              <section id="privacy" className={styles.section} aria-labelledby="heading-privacy">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>08</span>
                  <h2 id="heading-privacy" className={styles.sectionHeading}>
                    Privacy, Data &amp; Encrypted Credentials
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  We design VOID to minimize unnecessary exposure of your workspace data and
                  credentials:
                </p>
                <ul className={styles.list}>
                  <li>
                    <span className={styles.strong}>Encrypted API keys:</span> Third-party
                    provider API keys you save to your account are encrypted server-side using{' '}
                    <code className={styles.inlineCode}>AES-256-GCM</code> and scoped strictly to
                    your authenticated account so they can be decrypted only when fulfilling your
                    authorized requests.
                  </li>
                  <li>
                    <span className={styles.strong}>Local-first memory &amp; artifacts:</span>{' '}
                    Account-scoped workspace memory, saved scripts, and locally generated files
                    reside in your browser environment unless you explicitly export them or send
                    content to a connected external service.
                  </li>
                  <li>
                    <span className={styles.strong}>Authentication records:</span> Account
                    identifiers and session data required to authenticate you are processed
                    through Supabase.
                  </li>
                  <li>
                    <span className={styles.strong}>Outbound provider requests:</span> When you
                    run a prompt, voice turn, image request, or web search, relevant content is
                    transmitted to the provider endpoint needed to complete that action.
                  </li>
                </ul>
                <p className={styles.paragraph}>
                  While we apply industry-standard safeguards to protect stored credentials and
                  account data, no online system or transmission channel can be guaranteed to be
                  completely immune from risk. Please avoid pasting highly sensitive personal,
                  regulated, or classified information unless you have verified that your chosen
                  providers and browser environment meet your security requirements.
                </p>
              </section>

              <section id="ip" className={styles.section} aria-labelledby="heading-ip">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>09</span>
                  <h2 id="heading-ip" className={styles.sectionHeading}>
                    Intellectual Property
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  The VOID application, interface design, branding (including the VOID name logo
                  and black-hole symbol), source code, and documentation are owned by VOID and its
                  licensors and are protected by applicable intellectual property laws. Nothing in
                  these Terms grants you a right to use VOID&rsquo;s trademarks or branding
                  outside ordinary use of the Service.
                </p>
                <p className={styles.paragraph}>
                  As between you and VOID, you retain all rights to the prompts, files, data, and
                  content you submit (&ldquo;User Content&rdquo;). Subject to any rights or
                  restrictions imposed by your connected third-party AI providers and applicable
                  law, VOID claims no ownership over outputs generated for your workspace. You
                  grant VOID only the limited, temporary permission necessary to process, route,
                  and display your User Content to operate the features you request.
                </p>
              </section>

              <section
                id="availability"
                className={styles.section}
                aria-labelledby="heading-availability"
              >
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>10</span>
                  <h2 id="heading-availability" className={styles.sectionHeading}>
                    Service Availability &amp; Changes
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  We continuously refine VOID and may add, update, suspend, or retire features,
                  integrations, supported providers, or interface components at any time. While we
                  aim to keep the Service reliable, we do not guarantee uninterrupted, error-free,
                  or continuous availability.
                </p>
                <p className={styles.paragraph}>
                  Scheduled maintenance, upstream provider incidents, browser updates, or
                  security responses may temporarily limit access to some or all parts of VOID.
                </p>
              </section>

              <section id="disclaimers" className={styles.section} aria-labelledby="heading-disclaimers">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>11</span>
                  <h2 id="heading-disclaimers" className={styles.sectionHeading}>
                    Disclaimers &amp; Limitation of Liability
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  To the fullest extent permitted by applicable law, VOID is provided on an
                  &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of
                  any kind, whether express, implied, or statutory, including implied warranties
                  of merchantability, fitness for a particular purpose, accuracy, reliability,
                  and non-infringement.
                </p>
                <p className={styles.paragraph}>
                  To the maximum extent permitted by law, VOID and its creators, maintainers, and
                  contributors shall not be liable for any indirect, incidental, special,
                  consequential, exemplary, or punitive damages, or for any loss of data, profits,
                  revenue, goodwill, or third-party API charges arising out of or related to your
                  use of or inability to use the Service—including reliance on AI-generated
                  outputs, browser storage resets, or actions of external AI providers.
                </p>
                <p className={styles.paragraph}>
                  Where liability cannot be excluded by law, it is limited to the minimum extent
                  permitted by applicable law.
                </p>
              </section>

              <section id="termination" className={styles.section} aria-labelledby="heading-termination">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>12</span>
                  <h2 id="heading-termination" className={styles.sectionHeading}>
                    Termination &amp; Account Deletion
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  You may stop using VOID at any time, remove your saved provider API keys from
                  Settings, clear your local browser workspace data, and request or perform
                  account deletion where available. We also recommend revoking or rotating any
                  API keys directly with your third-party providers when closing an account.
                </p>
                <p className={styles.paragraph}>
                  We may suspend or terminate access to your account if we reasonably believe you
                  have violated these Terms, created a security or abuse risk, or if required to
                  do so by law. Provisions that by their nature should survive termination—such
                  as intellectual property, disclaimers, limitations of liability, and governing
                  terms—will remain in effect.
                </p>
              </section>

              <section id="governing" className={styles.section} aria-labelledby="heading-governing">
                <div className={styles.sectionHeader}>
                  <span className={styles.sectionIndex}>13</span>
                  <h2 id="heading-governing" className={styles.sectionHeading}>
                    Governing Terms &amp; Updates
                  </h2>
                </div>
                <p className={styles.paragraph}>
                  These Terms constitute the entire agreement between you and VOID regarding your
                  use of the Service and supersede any prior informal understandings. If any
                  provision of these Terms is held invalid or unenforceable, the remaining
                  provisions will continue in full force and effect. Our failure to enforce a
                  provision does not constitute a waiver of our right to enforce it later.
                </p>
                <p className={styles.paragraph}>
                  These Terms are governed by applicable law in the jurisdiction where the Service
                  operator is established, without regard to conflict-of-law principles, except
                  where mandatory consumer protection laws in your jurisdiction provide otherwise.
                </p>
                <p className={styles.paragraph}>
                  We may update these Terms from time to time to reflect new features, security
                  practices, or legal requirements. When we do, we will revise the &ldquo;Last
                  Updated&rdquo; date at the top of this page. Your continued use of VOID after
                  updated Terms are posted indicates your acceptance of the revised Terms.
                </p>
              </section>
            </article>
          </div>
        </div>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <p className={styles.footerCopy}>&copy; 2026 VOID</p>
          <Link href="/" className={styles.footerLink}>
            Back to sign in
          </Link>
        </div>
      </footer>
    </div>
  );
}
