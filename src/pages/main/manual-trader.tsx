import React, { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { api_base } from '@/external/bot-skeleton';
import { CONNECTION_STATUS } from '@/external/bot-skeleton/services/api/observables/connection-status-stream';
import { useApiBase } from '@/hooks/useApiBase';
import { useStore } from '@/hooks/useStore';

type TradeSettings = {
    symbol: string;
    contractType: 'CALL' | 'PUT';
    amount: string;
    duration: string;
    durationUnit: 't' | 's' | 'm' | 'h';
};

type TradeQuote = {
    id: string;
    askPrice: number;
    payout?: number;
    displayValue?: string;
    currency: string;
    loginid: string;
};

const INITIAL_SETTINGS: TradeSettings = {
    symbol: 'R_100',
    contractType: 'CALL',
    amount: '1',
    duration: '1',
    durationUnit: 'm',
};

const SYMBOLS = ['R_10', 'R_25', 'R_50', 'R_75', 'R_100'];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const getApiError = (response: unknown): string | null => {
    if (!isRecord(response) || !isRecord(response.error)) return null;
    return typeof response.error.message === 'string' ? response.error.message : 'Deriv could not process the request.';
};

const ManualTrader = observer(() => {
    const { client } = useStore();
    const { connectionStatus, isAuthorized, activeLoginid } = useApiBase();
    const [settings, setSettings] = useState(INITIAL_SETTINGS);
    const [quote, setQuote] = useState<TradeQuote | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

    const isConnected =
        Boolean(client?.is_logged_in) &&
        isAuthorized &&
        connectionStatus === CONNECTION_STATUS.OPENED &&
        Boolean(activeLoginid && client?.currency);

    const updateSetting = <K extends keyof TradeSettings>(key: K, value: TradeSettings[K]) => {
        setSettings(current => ({ ...current, [key]: value }));
        setQuote(null);
        setNotice(null);
    };

    const requestQuote = async () => {
        const amount = Number(settings.amount);
        const duration = Number(settings.duration);
        if (!Number.isFinite(amount) || amount <= 0) {
            setNotice({ kind: 'error', text: 'Enter a stake greater than zero.' });
            return;
        }
        if (!Number.isInteger(duration) || duration < 1) {
            setNotice({ kind: 'error', text: 'Enter a whole-number duration of at least 1.' });
            return;
        }
        if (!isConnected || !client?.currency || !api_base.api) {
            setNotice({
                kind: 'error',
                text: 'Log in to Deriv and wait for the account connection before requesting a quote.',
            });
            return;
        }

        setIsLoading(true);
        setQuote(null);
        setNotice(null);
        try {
            const response = await api_base.api.send({
                proposal: 1,
                amount,
                basis: 'stake',
                contract_type: settings.contractType,
                currency: client.currency,
                duration,
                duration_unit: settings.durationUnit,
                underlying_symbol: settings.symbol,
            });
            const apiError = getApiError(response);
            if (apiError) throw new Error(apiError);

            const proposal = isRecord(response) && isRecord(response.proposal) ? response.proposal : null;
            const proposalId = proposal?.id;
            const askPrice = Number(proposal?.ask_price);
            if (typeof proposalId !== 'string' || !proposalId || !Number.isFinite(askPrice)) {
                throw new Error('Deriv returned an incomplete quote. Please try again.');
            }

            setQuote({
                id: proposalId,
                askPrice,
                payout: Number.isFinite(Number(proposal.payout)) ? Number(proposal.payout) : undefined,
                displayValue: typeof proposal.display_value === 'string' ? proposal.display_value : undefined,
                currency: client.currency,
                loginid: activeLoginid,
            });
            setNotice({
                kind: 'success',
                text: `Quote ready for ${settings.symbol} ${settings.contractType}. Review the cost below before confirming.`,
            });
        } catch (error) {
            setNotice({
                kind: 'error',
                text: error instanceof Error ? error.message : 'Unable to request a quote from Deriv.',
            });
        } finally {
            setIsLoading(false);
        }
    };

    const confirmTrade = async () => {
        if (!quote || !isConnected || !api_base.api) {
            setQuote(null);
            setNotice({
                kind: 'error',
                text: 'Your quote or account connection is no longer valid. Request a fresh quote.',
            });
            return;
        }
        if (quote.loginid !== activeLoginid || quote.currency !== client?.currency) {
            setQuote(null);
            setNotice({ kind: 'error', text: 'The active account changed. Request a fresh quote for this account.' });
            return;
        }

        setIsLoading(true);
        setNotice(null);
        try {
            const response = await api_base.api.send({ buy: quote.id, price: quote.askPrice });
            const apiError = getApiError(response);
            if (apiError) throw new Error(apiError);
            const buy = isRecord(response) && isRecord(response.buy) ? response.buy : null;
            const contractId = buy?.contract_id;
            if (typeof contractId !== 'string' && typeof contractId !== 'number') {
                throw new Error('Deriv did not confirm the purchase.');
            }

            const transactionId = buy?.transaction_id;
            setQuote(null);
            setNotice({
                kind: 'success',
                text: `Trade placed. Contract ID: ${contractId}${
                    typeof transactionId === 'string' || typeof transactionId === 'number'
                        ? ` · Transaction ID: ${transactionId}`
                        : ''
                }`,
            });
        } catch (error) {
            setQuote(null);
            setNotice({
                kind: 'error',
                text: error instanceof Error ? error.message : 'Unable to place the trade.',
            });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <section className='luxen-module-content luxen-manual-trader'>
            <span className='luxen-module-content__eyebrow'>DERIV QUICK TRADE</span>
            <h2>MANUAL TRADER</h2>
            <p>
                Choose a contract, review Deriv’s live quote, then confirm each trade. Your existing Bot Builder is
                unchanged.
            </p>

            <div className='luxen-module-card luxen-manual-trader__card'>
                {!isConnected && (
                    <p className='luxen-manual-trader__connection'>
                        Log in with Deriv using the account controls above to enable trading.
                    </p>
                )}

                <div className='luxen-manual-trader__fields'>
                    <label>
                        Market
                        <select
                            value={settings.symbol}
                            onChange={event => updateSetting('symbol', event.target.value)}
                            disabled={isLoading}
                        >
                            {SYMBOLS.map(symbol => (
                                <option key={symbol} value={symbol}>
                                    {symbol.replace('_', ' ')}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Direction
                        <select
                            value={settings.contractType}
                            onChange={event =>
                                updateSetting('contractType', event.target.value as TradeSettings['contractType'])
                            }
                            disabled={isLoading}
                        >
                            <option value='CALL'>Rise (CALL)</option>
                            <option value='PUT'>Fall (PUT)</option>
                        </select>
                    </label>
                    <label>
                        Stake ({client?.currency || 'account currency'})
                        <input
                            type='number'
                            min='0.01'
                            step='0.01'
                            value={settings.amount}
                            onChange={event => updateSetting('amount', event.target.value)}
                            disabled={isLoading}
                        />
                    </label>
                    <label>
                        Duration
                        <div className='luxen-manual-trader__duration'>
                            <input
                                type='number'
                                min='1'
                                step='1'
                                value={settings.duration}
                                onChange={event => updateSetting('duration', event.target.value)}
                                disabled={isLoading}
                            />
                            <select
                                aria-label='Duration unit'
                                value={settings.durationUnit}
                                onChange={event =>
                                    updateSetting('durationUnit', event.target.value as TradeSettings['durationUnit'])
                                }
                                disabled={isLoading}
                            >
                                <option value='t'>ticks</option>
                                <option value='s'>seconds</option>
                                <option value='m'>minutes</option>
                                <option value='h'>hours</option>
                            </select>
                        </div>
                    </label>
                </div>

                <button
                    type='button'
                    className='luxen-module-action'
                    onClick={requestQuote}
                    disabled={!isConnected || isLoading}
                >
                    {isLoading && !quote ? 'Requesting quote…' : 'Get trade quote'}
                </button>

                {quote && (
                    <div className='luxen-manual-trader__quote' aria-label='Trade quote'>
                        <h3>Review before you trade</h3>
                        <p>
                            {settings.symbol} · {settings.contractType === 'CALL' ? 'Rise' : 'Fall'} ·{' '}
                            {settings.duration} {settings.durationUnit}
                        </p>
                        <p>Account: {quote.loginid}</p>
                        <p>
                            Stake: {quote.displayValue || quote.askPrice} {quote.currency}
                            {quote.payout !== undefined ? ` · Potential payout: ${quote.payout} ${quote.currency}` : ''}
                        </p>
                        <button
                            type='button'
                            className='luxen-module-action luxen-manual-trader__confirm'
                            onClick={confirmTrade}
                            disabled={isLoading}
                        >
                            {isLoading ? 'Placing trade…' : 'Confirm & place trade'}
                        </button>
                    </div>
                )}

                {notice && (
                    <p
                        className={`luxen-manual-trader__notice is-${notice.kind}`}
                        role={notice.kind === 'error' ? 'alert' : 'status'}
                    >
                        {notice.text}
                    </p>
                )}
            </div>
            <p className='luxen-module-content__note'>
                Trades use the currently selected Deriv account and can risk your stake. Check the account, market and
                quote before confirming.
            </p>
        </section>
    );
});

export default ManualTrader;
