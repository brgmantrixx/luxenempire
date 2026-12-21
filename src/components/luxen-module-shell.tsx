import React, { useEffect, useMemo, useState } from 'react';
import AnalysisTool from './analysis-tool';
import BulkTrader from './bulk-trader';
import PremiumWizardBots from './premium-wizard-bots';
import LiveDerivFeed from './live-deriv-feed';
import RunPanel from './run-panel';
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
                    {
                        id: 'cmv-pro-v2',
                        title: 'CMV PRO V2',
                        category: 'DIGIT CONTRACT STRATEGY',
                        description: 'A ready-to-load Deriv Blockly configuration for Digit Even contracts on Volatility 100. Inspect its blocks and adjust the settings before running.',
                        file: '/free-bots/cmv-pro-v2.xml',
                        chips: ['VOLATILITY 100', 'DIGIT EVEN', '1 TICK'],
                        iconTone: 'violet',
                        icon: <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M3 17.5 8.2 12l3.4 2.8L19.5 6.5' /><path d='M14.5 6.5h5v5' /><path d='M4 21h16' /></svg>,
                    },
                    {
                        id: 'luxen-pro-nexus-u8',
                        title: 'LUXEN PRO NEXUS U8',
                        category: 'LUXEN SERIES · DERIV BOT',
                        description: 'A pre-built LUXEN strategy configuration for the original Deriv Blockly workspace. Load its XML to inspect the blocks and customise the strategy before running.',
                        file: '/free-bots/luxen-pro-nexus-u8.xml',
                        chips: ['NEXUS U8', 'XML STRATEGY', 'BLOCKLY'],
                        iconTone: 'cyan',
                        icon: <svg viewBox='0 0 24 24' aria-hidden='true'><rect x='5' y='5' width='14' height='14' rx='3' /><path d='M9 9h6v6H9zM12 2v3M12 19v3M2 12h3M19 12h3M5 5 3.5 3.5M19 5l1.5-1.5M5 19l-1.5 1.5M19 19l1.5 1.5' /></svg>,
                    },
                ].map(bot => (
                    <article className={'luxen-free-bot-card luxen-free-bot-card--' + bot.iconTone} key={bot.id}>
                        <div className='luxen-free-bot-card-top'>
                            <span className='luxen-free-bot-tag'><i /> FREE</span>
                            <span className='luxen-free-bot-icon'>{bot.icon}</span>
                        </div>
                        <div className='luxen-free-bot-kicker'>{bot.category}</div>
                        <h2>{bot.title}</h2>
                        <p className='luxen-free-bot-desc'>{bot.description}</p>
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

const LuxenIntroLoader = () => {
    const [visible, setVisible] = useState(false);
    const [exiting, setExiting] = useState(false);
    const [progress, setProgress] = useState(0);
    const [statusIndex, setStatusIndex] = useState(0);
    const statuses = ['Connecting to Volatility Markets...', 'Loading live market data...', 'Syncing your account...', 'Almost ready...'];
    useEffect(() => {
        try { if (window.sessionStorage.getItem('luxen-pro-empire-intro-seen') === '1') return; window.sessionStorage.setItem('luxen-pro-empire-intro-seen', '1'); } catch { /* page-view fallback */ }
        setVisible(true);
        const started = Date.now();
        const tick = window.setInterval(() => { const elapsed = Date.now() - started; setProgress(Math.min(96, Math.round(elapsed / 3300 * 96))); setStatusIndex(Math.min(3, Math.floor(elapsed / 850))); }, 100);
        let finished = false;
        const finish = () => { if (finished) return; finished = true; window.clearInterval(tick); window.setTimeout(() => { setProgress(100); setExiting(true); window.setTimeout(() => setVisible(false), 500); }, Math.max(0, 2700 - (Date.now() - started))); };
        if (document.readyState === 'complete') finish(); else window.addEventListener('load', finish, { once: true });
        const fallback = window.setTimeout(finish, 4200);
        return () => { window.clearInterval(tick); window.clearTimeout(fallback); window.removeEventListener('load', finish); };
    }, []);
    useEffect(() => { if (!visible) return; document.documentElement.classList.add('luxen-intro-lock'); return () => document.documentElement.classList.remove('luxen-intro-lock'); }, [visible]);
    if (!visible) return null;
    return <div className={'luxen-intro-overlay' + (exiting ? ' is-exiting' : '')} role='status' aria-live='polite' aria-label='Preparing LUXEN PRO EMPIRE'>
        <div className='luxen-intro-candles' aria-hidden='true'>{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</div>
        <div className='luxen-intro-ticker' aria-hidden='true'>VOLATILITY MARKETS <b>● CONNECTING</b>　 SYNTHETIC INDICES <b>● LIVE FEED</b>　 LUXEN PRO EMPIRE <b>● TRADING HUB</b></div>
        <div className='luxen-intro-card'>
            <div className='luxen-intro-logo'><strong><span>LUXEN PRO</span> <em>EMPIRE</em></strong><small>TRADING HUB <i /> <b>LIVE</b></small></div>
            <div className='luxen-intro-divider' /><h2>Welcome to <span>LUXEN PRO</span> <em>EMPIRE</em></h2>
            <p className='luxen-intro-tagline'>Empowering your financial journey.</p>
            <div className='luxen-intro-progress-meta'><span>INITIALIZING WORKSPACE</span><b>{progress}%</b></div>
            <div className='luxen-intro-progress'><i style={{ width: progress + '%' }} /></div>
            <div className='luxen-intro-status'><span className='luxen-intro-spinner' />{statuses[statusIndex]}</div>
            <div className='luxen-intro-dots' aria-hidden='true'>{statuses.map((_, i) => <i key={i} className={i <= statusIndex ? 'is-active' : ''} />)}<i /><i /></div>
            <div className='luxen-intro-features'><div style={{ animationDelay: '0ms' }}><span>⌁</span><small>Advanced Charts</small></div><div style={{ animationDelay: '150ms' }}><span>⌘</span><small>Trading Bots</small></div><div style={{ animationDelay: '300ms' }}><span>◈</span><small>Copy Trading</small></div></div>
            <footer>Preparing a seamless trading experience for you.</footer>
        </div>
    </div>;
};

const LuxenModuleShell = ({ children }: { children: React.ReactNode }) => {
    const { dashboard, load_modal, run_panel } = useStore();
    const { is_dark_mode_on, setTheme } = useThemeSwitcher();
    const [activeModule, setActiveModule] = useState<ModuleId>(() =>
        window.location.hash.includes('bot_builder') ? 'bot-builder' : 'dashboard'
    );
    const [pendingBotImport, setPendingBotImport] = useState<{ xml: string; name: string; executeAfterLoad?: boolean } | null>(null);
    const [statusTime, setStatusTime] = useState(() => new Date());
    const [panelStateRestored, setPanelStateRestored] = useState(false);

    useEffect(() => {
        const timer = window.setInterval(() => setStatusTime(new Date()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    useEffect(() => {
        try {
            const savedPanelState = window.sessionStorage.getItem('luxen-run-panel-open');
            if (savedPanelState === '1') run_panel.toggleDrawer(true);
            if (savedPanelState === '0') run_panel.toggleDrawer(false);
        } catch { /* session storage may be unavailable */ }
        setPanelStateRestored(true);
    }, [run_panel]);

    useEffect(() => {
        if (!panelStateRestored) return;
        try { window.sessionStorage.setItem('luxen-run-panel-open', run_panel.is_drawer_open ? '1' : '0'); } catch { /* session storage may be unavailable */ }
    }, [panelStateRestored, run_panel.is_drawer_open]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && window.matchMedia('(max-width: 1023px)').matches && run_panel.is_drawer_open) {
                run_panel.toggleDrawer(false);
            }
        };
        const onRun = (event: MouseEvent) => {
            const target = event.target as HTMLElement | null;
            if (target?.closest('#db-animation__run-button')) {
                run_panel.setActiveTabIndex(1);
                run_panel.toggleDrawer(true);
            }
        };
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('click', onRun);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('click', onRun);
        };
    }, [run_panel, run_panel.is_drawer_open]);

    const selectModule = (id: ModuleId) => {
        setActiveModule(id);
        if (id === 'dashboard' || id === 'bot-builder') {
            const tab = id === 'dashboard' ? 0 : 1;
            dashboard.setActiveTab(tab);
            window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${id === 'dashboard' ? 'dashboard' : 'bot_builder'}`);
        }
    };

    const openBuilder = () => selectModule('bot-builder');

    const configureAndRunPremiumBot = (xml: string, botName: string) => {
        setPendingBotImport({ xml, name: botName, executeAfterLoad: true });
        dashboard.setActiveTab(1);
        setActiveModule('bot-builder');
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#bot_builder`);
    };

    const loadFreeBot = async (botPath: string, botName: string) => {
        try {
            const response = await fetch(botPath);
            if (!response.ok) throw new Error('Could not retrieve this public bot file.');
            const xmlText = await response.text();

            // Queue the import, reveal the existing Bot Builder, then let its Blockly
            // workspace finish its visible layout before replacing its current blocks.
            setPendingBotImport({ xml: xmlText, name: botName, executeAfterLoad: false });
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
                if (pendingBotImport.executeAfterLoad) {
                    window.setTimeout(() => {
                        // Invoke the same Deriv run-panel action as the native Run button.
                        // A synthetic DOM click can be ignored when the button is disabled or
                        // its rendered state has not caught up with the newly imported Blockly XML.
                        run_panel.setActiveTabIndex(0);
                        void run_panel.onRunButtonClick().then(() => {
                            if (!run_panel.is_running) {
                                window.alert('The configured NEXUS U8 bot was loaded, but Deriv did not start it. Check the Bot Builder blocks and Deriv account status, then press the native Run button.');
                            }
                        }).catch(error => {
                            window.alert(error instanceof Error ? error.message : 'The configured NEXUS U8 bot loaded, but Deriv could not start execution. Press the native Run button to review the error.');
                        });
                    }, 900);
                }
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
        <div className='luxen-shell' data-active-module={activeModule} data-panel-open={run_panel.is_drawer_open ? 'true' : 'false'}>
            <div className='luxen-sticky-header'>
            <header className='luxen-brandbar luxen-unified-topbar'>
                <div className='luxen-brand-lockup'>
                    <span className='luxen-brand-symbol'>L</span>
                    <div><strong><span>LUXEN PRO</span> <em>EMPIRE</em></strong><small>SMARTER TRADING WORKSPACE</small></div>
                </div>
                <nav className='luxen-module-nav' aria-label='LUXEN PRO EMPIRE modules'>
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
            </header>
            </div>
            <div className='luxen-workspace-content'>
                <LuxenIntroLoader />
                <LiveDerivFeed />
                {activeModule === 'dashboard' && <section className='luxen-hero-reveal' aria-label='Welcome'><p>GOOD {new Date().getHours() < 12 ? 'MORNING' : new Date().getHours() < 18 ? 'AFTERNOON' : 'EVENING'}</p><h1>Welcome to <span>LUXEN PRO</span> <em>EMPIRE</em><i aria-hidden='true' /></h1><small>Your intelligent gateway to the markets.</small></section>}
                <div className={`luxen-native-workspace ${activeModule !== 'dashboard' && activeModule !== 'bot-builder' ? 'is-module-inactive' : ''}`}>
                    {children}
                </div>
                {activeModule === 'analysis-tool' ? (
                    <AnalysisTool />
                ) : activeModule === 'premium-bot' ? (
                    <PremiumWizardBots onConfigureAndRun={configureAndRunPremiumBot} />
                ) : activeModule !== 'dashboard' && activeModule !== 'bot-builder' && activeModule !== 'bulk-trader' ? (
                    <ModuleLanding module={activeModule} onOpenBuilder={openBuilder} onLoadFreeBot={loadFreeBot} />
                ) : null}
                <div className='luxen-bulk-module-host' hidden={activeModule !== 'bulk-trader'}>
                    <BulkTrader />
                </div>
            </div>
            {/* Keep Deriv's native Summary / Transactions / Journal drawer mounted outside
                the module workspace, which is display:none when a LUXEN module is active. */}
            <RunPanel />
            <footer className='luxen-statusbar' aria-label='Workspace status'>
                <span className='luxen-statusbar-connection'><i /> WORKSPACE</span>
                <span className='luxen-statusbar-time'>GMT {statusTime.toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                <button className='luxen-theme-toggle luxen-statusbar-theme' type='button' aria-label='Toggle appearance' title='Toggle appearance' onClick={() => setTheme(is_dark_mode_on ? 'light' : 'dark')}>{is_dark_mode_on ? '☼' : '☾'}</button>
                <span className='luxen-statusbar-language'>🇬🇧 EN</span>
                <button className='luxen-statusbar-fullscreen' type='button' aria-label='Toggle fullscreen' title='Toggle fullscreen' onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.(); }}>⛶</button>
            </footer>
            {run_panel.is_drawer_open && <button className='luxen-panel-backdrop' type='button' aria-label='Close transactions panel' onClick={() => run_panel.toggleDrawer(false)} />}
            <div className='luxen-risk-disclaimer' role='note' title='Trading involves risk. Past performance does not guarantee future results.'><span aria-hidden='true'>⚠</span> Risk Disclaimer</div>
            <button className='luxen-panel-toggle' type='button' aria-expanded={run_panel.is_drawer_open} aria-label={run_panel.is_drawer_open ? 'Hide panel' : 'Show panel'} title={run_panel.is_drawer_open ? 'Hide panel' : 'Show panel'} onClick={() => run_panel.toggleDrawer(!run_panel.is_drawer_open)}>{run_panel.is_drawer_open ? '»' : '«'}</button>
        </div>
    );
};

export default LuxenModuleShell;
