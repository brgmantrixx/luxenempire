import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { api_base } from '@/external/bot-skeleton';
import { useApiBase } from '@/hooks/useApiBase';
import { useStore } from '@/hooks/useStore';
import ManualTrader from '../manual-trader';

jest.mock('@/external/bot-skeleton', () => ({
    api_base: { api: { send: jest.fn() } },
}));

jest.mock('@/hooks/useApiBase', () => ({
    useApiBase: jest.fn(),
}));

jest.mock('@/hooks/useStore', () => ({
    useStore: jest.fn(),
}));

const mockSend = api_base.api.send as jest.Mock;
const mockUseApiBase = useApiBase as jest.Mock;
const mockUseStore = useStore as jest.Mock;

describe('ManualTrader', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUseApiBase.mockReturnValue({
            connectionStatus: 'opened',
            isAuthorized: true,
            activeLoginid: 'CR123',
        });
        mockUseStore.mockReturnValue({
            client: { currency: 'USD', is_logged_in: true },
        });
    });

    it('requests a quote and buys only after explicit confirmation', async () => {
        mockSend
            .mockResolvedValueOnce({
                proposal: { id: 'proposal-1', ask_price: 1, payout: 1.9, display_value: '1.00' },
            })
            .mockResolvedValueOnce({
                buy: { contract_id: 345, transaction_id: 678 },
            });

        render(<ManualTrader />);
        fireEvent.click(screen.getByRole('button', { name: 'Get trade quote' }));

        await screen.findByRole('button', { name: 'Confirm & place trade' });
        expect(mockSend).toHaveBeenNthCalledWith(1, {
            proposal: 1,
            amount: 1,
            basis: 'stake',
            contract_type: 'CALL',
            currency: 'USD',
            duration: 1,
            duration_unit: 'm',
            underlying_symbol: 'R_100',
        });

        fireEvent.click(screen.getByRole('button', { name: 'Confirm & place trade' }));
        await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(2));
        expect(mockSend).toHaveBeenNthCalledWith(2, { buy: 'proposal-1', price: 1 });
        expect(await screen.findByRole('status')).toHaveTextContent('Contract ID: 345');
    });

    it('disables trading until the Deriv account is authorized', () => {
        mockUseApiBase.mockReturnValue({
            connectionStatus: 'opened',
            isAuthorized: false,
            activeLoginid: '',
        });
        mockUseStore.mockReturnValue({
            client: { currency: 'USD', is_logged_in: false },
        });

        render(<ManualTrader />);

        expect(screen.getByRole('button', { name: 'Get trade quote' })).toBeDisabled();
        expect(mockSend).not.toHaveBeenCalled();
    });
});
