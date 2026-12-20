import React, { useEffect, useMemo, useState } from 'react';
import { generateOAuthURL } from '@/components/shared';
import AnalysisTool from './analysis-tool';
import useThemeSwitcher from '@/hooks/useThemeSwitcher';
import { useStore } from '@/hooks/useStore';
import './luxen-module-shell.scss';

type ModuleId = 'dashboard' | 'bot-builder' | 'free-bot' | 'premium-bot' | 'analysis-tool' | 'bulk-trader';

const MODULES: { id: ModuleId; label: string; icon: string; description: string }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: '⌂', description: 'Your trading workspace at a glance' },
    { id: 'bot-builder', label: 'Bot Builder', icon: '⌘', description: 'Build and run automated strategies' },
    { id: 'free-bot', label: 'Free Bot', icon: '◇', description: 'Explore starter bot strategies' },
    { id: 'premium-bot', label: 'Premium Bot', icon: '✦', description: 'Advanced strategy collection' },
    { id: 'analysis-tool', label: 'Analysis Tool', icon: '◉', description: 'Market and digit intelligence' },
    { id: 'bulk-trader', label: 'BulkTrader', icon: '▥', description: 'Manage multiple trade setups' },
];

const ModuleLanding = ({ module, onOpenBuilder, onLoadFreeBot }: { module: ModuleId; onOpenBuilder: () => void; onLoadFreeBot: (botPath: string, botName: string) => void }) => {
    const content = useMemo(() => {
        switch (module) {
            case 'free-bot':
                return {
                    eyebrow: 'STRATEGY LIBRARY',
                    title: 'Free Bot',
                    description: 'Browse starter strategies and open the original Blockly workspace to inspect or customise a bot.',
                    cards: [
                        ['Starter strategy', 'A clean starting point for a new Blockly strategy.'],
                        ['Digit strategy', 'A workspace for digit-contract strategy development.'],
                        ['Risk-controlled template', 'A template focused on clear entry and exit rules.'],
                    ],
                    action: 'Open Bot Builder',
                    note: 'Your existing Blockly editor, toolbox and bot execution engine remain the source of truth for building and running bots.',
                };
            case 'premium-bot':
                return {
                    eyebrow: 'MEMBERSHIP LIBRARY',
                    title: 'Premium Bot',
                    description: 'A dedicated home for member strategies, premium downloads and subscription access.',
                    cards: [
                        ['Premium strategies', 'Reserved for verified member bot releases.'],
                        ['Strategy updates', 'Version notes and improvements for published bots.'],
                        ['Member access', 'A single place for membership entitlements.'],
                    ],
                    action: 'Open Bot Builder',
                    note: 'Premium purchasing, payment verification and gated bot delivery must be connected before paid access is enabled. No payment is simulated here.',
                };
            case 'analysis-tool':
                return {
                    eyebrow: 'MARKET INTELLIGENCE',
                    title: 'Analysis Tool',
                    description: 'A workspace for live market analysis, digit distribution and signal research.',
                    cards: [
                        ['Digit distribution', 'Display frequency and percentage distribution for the selected market.'],
                        ['Even / Odd', 'Compare parity distribution over a selected tick window.'],
                        ['Over / Under', 'Review digit thresholds and recent market behaviour.'],
                    ],
                    action: 'Open Bot Builder',
                    note: 'Live tick observations and historical digit frequencies are displayed in the Analysis Tool workspace below. Statistics are descriptive only, not trade recommendations.',
                };
            case 'bulk-trader':
                return {
                    eyebrow: 'EXECUTION WORKSPACE',
                    title: 'BulkTrader',
                    description: 'A dedicated module for preparing and managing multiple trade configurations.',
                    cards: [
                        ['Multi-market setup', 'Organise intended markets and contract configurations.'],
                        ['Execution controls', 'A single place for run, stop and status controls.'],
                        ['Risk overview', 'Review exposure and limits before execution is enabled.'],
                    ],
                    action: 'Open Bot Builder',
                    note: 'Bulk execution is not activated by this navigation shell. Any multi-contract execution must be implemented against the existing Deriv API with explicit risk limits and user confirmation.',
                };
            default:
                return null;
        }
    }, [module]);

    if (!content) return null;

    if (module === 'free-bot') return (
        <section className='luxen-module-page luxen-free-bot-library' aria-labelledby='luxen-module-title'>
            <div className='luxen-module-heading'><div><span className='luxen-eyebrow'>PUBLIC STRATEGY VAULT · OPEN ACCESS</span><h1 id='luxen-module-title'>Free Bot Library</h1><p>Choose a strategy card to load its Blockly configuration into Bot Builder. Visitors can preview and customise the XML; trading requires their own Deriv connection.</p></div><span className='luxen-module-status'><i /> VISITOR ACCESS</span></div>
            <div className='luxen-free-bot-grid'>
                {[
                    { id: 'cmv-pro-v2', title: 'CMV PRO V2', category: 'DIGITS · EVEN/ODD · SYNTHETIC', file: '/free-bots/cmv-pro-v2.xml', chips: ['VOLATILITY 100', 'DIGIT EVEN', '1 TICK'] },
                    { id: 'luxen-pro-nexus-u8', title: 'LUXEN PRO NEXUS U8', category: 'LUXEN SERIES · DERIV BOT', file: '/free-bots/luxen-pro-nexus-u8.xml', chips: ['NEXUS U8', 'XML STRATEGY', 'BLOCKLY'] },
                ].map(bot => (
                    <article className='luxen-free-bot-card' key={bot.id}>
                        <div className='luxen-free-bot-card-top'><span className='luxen-free-bot-icon'>◈</span><span className='luxen-free-bot-tag'>FREE · XML</span></div>
                        <div className='luxen-free-bot-kicker'>{bot.category}</div>
                        <h2>{bot.title}</h2>
                        <div className='luxen-free-bot-chips'>{bot.chips.map(chip => <span key={chip}>{chip}</span>)}</div>
                        <button className='luxen-free-bot-load' type='button' onClick={() => onLoadFreeBot(bot.file, bot.title)}>Load into Bot Builder <span>↗</span></button>
                    </article>
                ))}
            </div>
            <div className='luxen-module-note'><span className='luxen-note-mark'>i</span><p>Bot files are publicly available to visitors. Loading only imports the configuration; it does not start trading or bypass Deriv authentication. Strategy results are not guaranteed.</p></div>
        </section>
    );

    return (
        <section className='luxen-module-page' aria-labelledby='luxen-module-title'>
            <div className='luxen-module-heading'>
                <div>
                    <span className='luxen-eyebrow'>{content.eyebrow}</span>
                    <h1 id='luxen-module-title'>{content.title}</h1>
                    <p>{content.description}</p>
                </div>
                <span className='luxen-module-status'><i /> MODULE WORKSPACE</span>
            </div>
            <div className='luxen-module-cards'>
                {content.cards.map(([title, description], index) => (
                    <article className='luxen-feature-card' key={title}>
                        <span className='luxen-feature-index'>0{index + 1}</span>
                        <h2>{title}</h2>
                        <p>{description}</p>
                    </article>
                ))}
            </div>
            <div className='luxen-module-note'>
                <span className='luxen-note-mark'>i</span>
                <p>{content.note}</p>
            </div>
            <button className='luxen-primary-action' onClick={onOpenBuilder} type='button'>
                {content.action} <span aria-hidden='true'>↗</span>
            </button>
        </section>
    );
};

const LuxenModuleShell = ({ children }: { children: React.ReactNode }) => {
    const { dashboard, load_modal } = useStore();
    const { is_dark_mode_on, setTheme } = useThemeSwitcher();
    const [activeModule, setActiveModule] = useState<ModuleId>(() =>
        window.location.hash.includes('bot_builder') ? 'bot-builder' : 'dashboard'
    );
    const [pendingBotImport, setPendingBotImport] = useState<{ xml: string; name: string } | null>(null);

    const selectModule = (id: ModuleId) => {
        setActiveModule(id);
        if (id === 'dashboard' || id === 'bot-builder') {
            const tab = id === 'dashboard' ? 0 : 1;
            dashboard.setActiveTab(tab);
            window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${id === 'dashboard' ? 'dashboard' : 'bot_builder'}`);
        }
    };

    const openBuilder = () => selectModule('bot-builder');

    const handleLogin = async () => {
        try {
            const oauthUrl = await generateOAuthURL();
            if (oauthUrl) window.location.assign(oauthUrl);
        } catch (error) {
            console.error('Unable to start Deriv login:', error);
        }
    };

    const loadFreeBot = async (botPath: string, botName: string) => {
        try {
            const response = await fetch(botPath);
            if (!response.ok) throw new Error('Could not retrieve this public bot file.');
            const xmlText = await response.text();

            // Queue the import, reveal the existing Bot Builder, then let its Blockly
            // workspace finish its visible layout before replacing its current blocks.
            setPendingBotImport({ xml: xmlText, name: botName });
            selectModule('bot-builder');
        } catch (error) {
            window.alert(error instanceof Error ? error.message : 'Unable to retrieve this bot configuration.');
        }
    };

    useEffect(() => {
        if (activeModule !== 'bot-builder' || !pendingBotImport) return;

        let frame = 0;
        let attempts = 0;
        let cancelled = false;

        const importWhenReady = () => {
            if (cancelled) return;

            const Blockly = window.Blockly as any;
            const workspace = Blockly?.derivWorkspace;
            const textToDom = Blockly?.Xml?.textToDom ?? Blockly?.utils?.xml?.textToDom;
            const domToWorkspace = Blockly?.Xml?.domToWorkspace ?? Blockly?.utils?.xml?.domToWorkspace;

            if (!workspace || !textToDom || !domToWorkspace) {
                attempts += 1;
                if (attempts < 60) {
                    frame = window.requestAnimationFrame(importWhenReady);
                } else {
                    setPendingBotImport(null);
                    window.alert('Bot Builder is still initializing. Please open Bot Builder and try loading the bot again.');
                }
                return;
            }

            try {
                // Parse before clearing so a malformed XML file cannot erase the current bot.
                const xmlDom = textToDom(pendingBotImport.xml);
                Blockly.svgResize?.(workspace);
                workspace.clear();
                domToWorkspace(xmlDom, workspace);
                Blockly.svgResize?.(workspace);
                workspace.render?.();
                workspace.scrollCenter?.();
                setPendingBotImport(null);
            } catch (error) {
                setPendingBotImport(null);
                window.alert(error instanceof Error ? error.message : 'Unable to import this bot configuration into Blockly.');
            }
        };

        // Two animation frames ensure the Bot Builder tab is visible and measurable.
        frame = window.requestAnimationFrame(() => {
            frame = window.requestAnimationFrame(importWhenReady);
        });

        return () => {
            cancelled = true;
            window.cancelAnimationFrame(frame);
        };
    }, [activeModule, pendingBotImport]);

    return (
        <div className='luxen-shell' data-active-module={activeModule}>
            <div className='luxen-sticky-header'>
            <header className='luxen-brandbar'>
                <div className='luxen-brand-lockup'>
                    <span className='luxen-brand-symbol'>L</span>
                    <div><strong>LUXEN <em>TRADES</em></strong><small>SMARTER TRADING WORKSPACE</small></div>
                </div>
                <div className='luxen-brand-meta'><span className='luxen-live-dot' /> DERIV PLATFORM <b>●</b> RESPONSIVE WORKSPACE</div>
                <div className='luxen-header-actions'>
                    <button className='luxen-auth-button luxen-auth-button--login' type='button' onClick={handleLogin}>Log In</button>
                    <a className='luxen-auth-button luxen-auth-button--signup' href={process.env.NEXT_PUBLIC_DERIV_REFERRAL_LINK || 'https://deriv.com/'} target='_blank' rel='noreferrer'>Sign Up</a>
                    <button className='luxen-theme-toggle' type='button' aria-label='Toggle appearance' onClick={() => setTheme(is_dark_mode_on ? 'light' : 'dark')}>{is_dark_mode_on ? '☼' : '☾'}</button>
                </div>
            </header>
            <nav className='luxen-module-nav' aria-label='LUXEN TRADES modules'>
                {MODULES.map(item => (
                    <button
                        aria-current={activeModule === item.id ? 'page' : undefined}
                        className={activeModule === item.id ? 'is-active' : ''}
                        key={item.id}
                        onClick={() => selectModule(item.id)}
                        title={item.description}
                        type='button'
                    >
                        <span className='luxen-nav-icon' aria-hidden='true'>{item.icon}</span>
                        <span>{item.label}</span>
                    </button>
                ))}
            </nav>
            </div>
            <div className='luxen-workspace-content'>
                <div className={`luxen-native-workspace ${activeModule !== 'dashboard' && activeModule !== 'bot-builder' ? 'is-module-inactive' : ''}`}>
                    {children}
                </div>
                {activeModule === 'analysis-tool' ? (
                    <AnalysisTool />
                ) : activeModule !== 'dashboard' && activeModule !== 'bot-builder' ? (
                    <ModuleLanding module={activeModule} onOpenBuilder={openBuilder} onLoadFreeBot={loadFreeBot} />
                ) : null}
            </div>
        </div>
    );
};

export default LuxenModuleShell;
