import React, { useMemo, useState } from 'react';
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

const ModuleLanding = ({ module, onOpenBuilder }: { module: ModuleId; onOpenBuilder: () => void }) => {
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
    const { dashboard } = useStore();
    const { is_dark_mode_on, setTheme } = useThemeSwitcher();
    const [activeModule, setActiveModule] = useState<ModuleId>(() =>
        window.location.hash.includes('bot_builder') ? 'bot-builder' : 'dashboard'
    );

    const selectModule = (id: ModuleId) => {
        setActiveModule(id);
        if (id === 'dashboard' || id === 'bot-builder') {
            const tab = id === 'dashboard' ? 0 : 1;
            dashboard.setActiveTab(tab);
            window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${id === 'dashboard' ? 'dashboard' : 'bot_builder'}`);
        }
    };

    const openBuilder = () => selectModule('bot-builder');

    return (
        <div className='luxen-shell' data-active-module={activeModule}>
            <div className='luxen-sticky-header'>
            <header className='luxen-brandbar'>
                <div className='luxen-brand-lockup'>
                    <span className='luxen-brand-symbol'>L</span>
                    <div><strong>LUXEN <em>TRADES</em></strong><small>SMARTER TRADING WORKSPACE</small></div>
                </div>
                <div className='luxen-brand-meta'><span className='luxen-live-dot' /> DERIV PLATFORM <b>●</b> RESPONSIVE WORKSPACE <button className='luxen-theme-toggle' type='button' aria-label='Toggle appearance' onClick={() => setTheme(is_dark_mode_on ? 'light' : 'dark')}>{is_dark_mode_on ? '☼' : '☾'}</button></div>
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
                <div className='luxen-native-workspace' hidden={activeModule !== 'dashboard' && activeModule !== 'bot-builder'}>
                    {children}
                </div>
                {activeModule === 'analysis-tool' ? (
                    <AnalysisTool />
                ) : activeModule !== 'dashboard' && activeModule !== 'bot-builder' ? (
                    <ModuleLanding module={activeModule} onOpenBuilder={openBuilder} />
                ) : null}
            </div>
        </div>
    );
};

export default LuxenModuleShell;
