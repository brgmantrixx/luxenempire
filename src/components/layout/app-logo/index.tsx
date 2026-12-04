import { useState } from 'react';
import { localize } from '@deriv-com/translations';
import useThemeSwitcher from '@/hooks/useThemeSwitcher';
import { LogoMark } from './LogoMark';
import './app-logo.scss';

export const AppLogo = () => {
    const [is_theme_picker_open, setIsThemePickerOpen] = useState(false);
    const { is_dark_mode_on, setTheme } = useThemeSwitcher();

    const chooseTheme = (theme: 'dark' | 'light') => {
        setTheme(theme);
        setIsThemePickerOpen(false);
    };

    return (
        <>
            <button
                type='button'
                className='app-header__logo'
                aria-label={localize('Choose appearance')}
                aria-haspopup='dialog'
                aria-expanded={is_theme_picker_open}
                onClick={() => setIsThemePickerOpen(open => !open)}
            >
                <LogoMark height={32} />
            </button>
            {is_theme_picker_open && (
                <div
                    className='luxen-theme-picker__backdrop'
                    onMouseDown={event => {
                        if (event.target === event.currentTarget) setIsThemePickerOpen(false);
                    }}
                >
                    <section
                        className='luxen-theme-picker'
                        role='dialog'
                        aria-modal='true'
                        aria-labelledby='luxen-theme-picker-title'
                    >
                        <div className='luxen-theme-picker__heading'>
                            <div>
                                <p className='luxen-theme-picker__eyebrow'>LUXEN EMPIRE</p>
                                <h2 id='luxen-theme-picker-title'>{localize('Choose your theme')}</h2>
                                <p>{localize('Select the appearance that is easiest for you to read.')}</p>
                            </div>
                            <button
                                type='button'
                                className='luxen-theme-picker__close'
                                aria-label={localize('Close')}
                                onClick={() => setIsThemePickerOpen(false)}
                            >
                                ×
                            </button>
                        </div>
                        <div className='luxen-theme-picker__choices'>
                            <button
                                type='button'
                                className={`luxen-theme-choice luxen-theme-choice--dark${is_dark_mode_on ? ' is-selected' : ''}`}
                                aria-pressed={is_dark_mode_on}
                                onClick={() => chooseTheme('dark')}
                            >
                                <span className='luxen-theme-choice__preview luxen-theme-choice__preview--dark'>
                                    <span />
                                    <span />
                                    <span />
                                </span>
                                <span className='luxen-theme-choice__copy'>
                                    <strong>{localize('Dark mode')}</strong>
                                    <small>{localize('Dark surfaces with bright, high-contrast text')}</small>
                                </span>
                                {is_dark_mode_on && <span className='luxen-theme-choice__check'>✓</span>}
                            </button>
                            <button
                                type='button'
                                className={`luxen-theme-choice luxen-theme-choice--light${!is_dark_mode_on ? ' is-selected' : ''}`}
                                aria-pressed={!is_dark_mode_on}
                                onClick={() => chooseTheme('light')}
                            >
                                <span className='luxen-theme-choice__preview luxen-theme-choice__preview--light'>
                                    <span />
                                    <span />
                                    <span />
                                </span>
                                <span className='luxen-theme-choice__copy'>
                                    <strong>{localize('Light mode')}</strong>
                                    <small>{localize('Light surfaces with dark, easy-to-read text')}</small>
                                </span>
                                {!is_dark_mode_on && <span className='luxen-theme-choice__check'>✓</span>}
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </>
    );
};
