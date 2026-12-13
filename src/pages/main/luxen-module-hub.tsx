import React from 'react';
import ManualTrader from './manual-trader';

type LuxenModuleHubProps = {
    moduleName: string;
    onOpenStrategyLibrary: () => void;
    onOpenBuilder: () => void;
    onOpenTutorials: () => void;
};

const ModuleAction = ({ label, onClick, secondary = false }: { label: string; onClick: () => void; secondary?: boolean }) => (
    <button
        type='button'
        className={secondary ? 'luxen-module-action luxen-module-action--secondary' : 'luxen-module-action'}
        onClick={onClick}
    >
        {label}
    </button>
);

const LuxenModuleHub = ({
    moduleName,
    onOpenStrategyLibrary,
    onOpenBuilder,
    onOpenTutorials,
}: LuxenModuleHubProps) => {
    if (moduleName === 'FREE BOT') {
        return (
            <section className='luxen-module-content'>
                <span className='luxen-module-content__eyebrow'>STRATEGY LIBRARY</span>
                <h2>FREE BOT</h2>
                <p>Browse and load strategies through the original Deriv strategy loader. Loaded XML strategies continue to run inside the existing Blockly Bot Builder.</p>
                <div className='luxen-module-card'>
                    <h3>Open strategy library</h3>
                    <p>Use the existing Recent and Local import workflow. No bot XML is rewritten by this module.</p>
                    <ModuleAction label='Open strategy library' onClick={onOpenStrategyLibrary} />
                </div>
                <div className='luxen-module-card'>
                    <h3>Build or run a strategy</h3>
                    <p>Continue in the original Blockly workspace with its existing Run, Stop and transaction controls.</p>
                    <ModuleAction label='Open Bot Builder' onClick={onOpenBuilder} secondary />
                </div>
            </section>
        );
    }

    if (moduleName === 'PREMIUM BOT') {
        return (
            <section className='luxen-module-content'>
                <span className='luxen-module-content__eyebrow'>MEMBERSHIP STRATEGIES</span>
                <h2>PREMIUM BOT</h2>
                <div className='luxen-module-card'>
                    <h3>Premium strategy access</h3>
                    <p>The repository does not yet contain a verified subscription, payment or entitlement service. This page is reserved for the premium catalogue; it will not pretend a purchase or membership check has occurred.</p>
                    <ModuleAction label='Explore Bot Builder' onClick={onOpenBuilder} />
                </div>
                <p className='luxen-module-content__note'>Premium checkout and access verification must be connected before premium strategies can be unlocked.</p>
            </section>
        );
    }

    if (moduleName === 'MANUAL TRADER') {
        return <ManualTrader />;
    }

    if (moduleName === 'PRO EDGE') {
        return (
            <section className='luxen-module-content'>
                <span className='luxen-module-content__eyebrow'>ADVANCED STRATEGY WORKSPACE</span>
                <h2>PRO EDGE</h2>
                <div className='luxen-module-card'>
                    <h3>Advanced bot strategies</h3>
                    <p>Use the existing Blockly engine and Deriv risk-management examples while the dedicated Pro Edge strategy controls are integrated.</p>
                    <ModuleAction label='Open existing strategy library' onClick={onOpenStrategyLibrary} />
                    <ModuleAction label='Open Bot Builder' onClick={onOpenBuilder} secondary />
                </div>
                <div className='luxen-module-card'>
                    <h3>Learn the existing controls</h3>
                    <p>Review the original Deriv bot guides before running an advanced strategy.</p>
                    <ModuleAction label='Open Tutorials' onClick={onOpenTutorials} secondary />
                </div>
            </section>
        );
    }

    return null;
};

export default LuxenModuleHub;
