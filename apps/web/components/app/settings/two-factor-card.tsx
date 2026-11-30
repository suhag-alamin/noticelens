'use client';

import * as React from 'react';
import QRCode from 'qrcode';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { authApi, type TwoFactorSetup } from '@/lib/api/auth';
import { describeAuthError } from '@/lib/api/auth-errors';
import { SettingsCard } from './settings-screen';

type Step = 'idle' | 'password' | 'scan' | 'disable';

function secretFrom(uri: string): string {
  return new URL(uri).searchParams.get('secret') ?? '';
}

export function TwoFactorCard() {
  const { toast } = useToast();
  const [isOn, setIsOn] = React.useState<boolean | null>(null);
  const [step, setStep] = React.useState<Step>('idle');
  const [password, setPassword] = React.useState('');
  const [code, setCode] = React.useState('');
  const [setup, setSetup] = React.useState<TwoFactorSetup | null>(null);
  const [qr, setQr] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isBusy, setIsBusy] = React.useState(false);

  React.useEffect(() => {
    authApi
      .currentUser()
      .then((result) => setIsOn(result?.user.twoFactorEnabled ?? false))
      .catch(() => setIsOn(false));
  }, []);

  const run = async (work: () => Promise<void>) => {
    setError(null);
    setIsBusy(true);
    try {
      await work();
    } catch (cause) {
      setError(describeAuthError(cause));
    } finally {
      setIsBusy(false);
    }
  };

  const reset = () => {
    setStep('idle');
    setPassword('');
    setCode('');
    setSetup(null);
    setQr(null);
    setError(null);
  };

  const begin = () =>
    run(async () => {
      const result = await authApi.enableTwoFactor(password);
      if (!result) throw new Error('empty response');
      setSetup(result);
      setQr(await QRCode.toDataURL(result.totpURI, { margin: 1, width: 192 }));
      setPassword('');
      setStep('scan');
    });

  const confirm = () =>
    run(async () => {
      await authApi.verifyTotp(code);
      setIsOn(true);
      toast({ title: 'Two-factor authentication is on', tone: 'success' });
      reset();
    });

  const disable = () =>
    run(async () => {
      await authApi.disableTwoFactor(password);
      setIsOn(false);
      toast({ title: 'Two-factor authentication is off', tone: 'success' });
      reset();
    });

  return (
    <SettingsCard
      title="Two-factor authentication"
      description="Use an authenticator app for a second sign-in step."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-base">
          Status:{' '}
          <Badge variant={isOn ? 'success' : 'warning'}>
            {isOn === null ? 'Checking' : isOn ? 'On' : 'Off'}
          </Badge>
        </p>
        {step === 'idle' && isOn !== null ? (
          isOn ? (
            <Button variant="secondary" onClick={() => setStep('disable')}>
              Turn off
            </Button>
          ) : (
            <Button onClick={() => setStep('password')}>Set up</Button>
          )
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {step === 'password' || step === 'disable' ? (
        <form
          className="mt-4 flex max-w-md flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void (step === 'password' ? begin() : disable());
          }}
        >
          <Field id="tf-password" label="Confirm your password">
            <Input
              id="tf-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={isBusy || password.length === 0}>
              {step === 'password' ? 'Continue' : 'Turn off'}
            </Button>
            <Button type="button" variant="ghost" onClick={reset}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {step === 'scan' && setup ? (
        <div className="mt-4 flex max-w-md flex-col gap-4">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- inline data URL, next/image does not apply
            <img src={qr} alt="QR code for your authenticator app" width={192} height={192} />
          ) : null}
          <p className="text-sm text-ink-muted">
            Scan the code, or enter this key by hand:{' '}
            <span className="font-mono text-ink">{secretFrom(setup.totpURI)}</span>
          </p>
          <div>
            <p className="text-sm font-medium">Backup codes</p>
            <p className="text-sm text-ink-muted">
              Save these now. Each works once and they are not shown again.
            </p>
            <ul className="mt-2 grid grid-cols-2 gap-1 font-mono text-sm">
              {setup.backupCodes.map((backupCode) => (
                <li key={backupCode}>{backupCode}</li>
              ))}
            </ul>
          </div>
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            <Field id="tf-confirm" label="6-digit code">
              <Input
                id="tf-confirm"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" disabled={isBusy || code.length !== 6}>
                Turn on
              </Button>
              <Button type="button" variant="ghost" onClick={reset}>
                Cancel
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </SettingsCard>
  );
}
