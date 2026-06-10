'use client';

import { FormEvent, useMemo, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { ActionButton } from '@/components/lms/action-button';
import { MaterialIcon } from '@/components/lms/material-icon';
import { formatPriceDisplay } from '@/lib/price';

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || '';

interface CheckoutFormProps {
  amount: number;
  onSuccess: (paymentIntentId: string) => void | Promise<void>;
  onCancel: () => void;
  onError: (message: string) => void;
}

function CheckoutForm({ amount, onSuccess, onCancel, onError }: CheckoutFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!stripe || !elements) return;

    setSubmitting(true);
    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        redirect: 'if_required',
      });

      if (error) {
        onError(error.message ?? 'Payment failed');
        return;
      }

      if (paymentIntent?.status === 'succeeded' && paymentIntent.id) {
        await onSuccess(paymentIntent.id);
        return;
      }

      onError('Payment was not completed. Please try again.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="rounded-xl border border-surface-variant bg-surface-container-low p-4">
        <PaymentElement
          options={{
            layout: 'tabs',
          }}
        />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <ActionButton
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={submitting}
          className="w-full rounded-xl py-3"
        >
          Back
        </ActionButton>
        <ActionButton
          type="submit"
          loading={submitting}
          loadingText="Processing…"
          disabled={!stripe || !elements}
          className="w-full rounded-xl py-3 font-semibold"
        >
          Pay ${formatPriceDisplay(amount)}
          <MaterialIcon name="lock" size={18} />
        </ActionButton>
      </div>
    </form>
  );
}

export interface CourseEnrollmentCheckoutProps {
  clientSecret: string;
  amount: number;
  onSuccess: (paymentIntentId: string) => void | Promise<void>;
  onCancel: () => void;
  onError: (message: string) => void;
}

export function CourseEnrollmentCheckout({
  clientSecret,
  amount,
  onSuccess,
  onCancel,
  onError,
}: CourseEnrollmentCheckoutProps) {
  const stripePromise = useMemo(
    () => (publishableKey ? loadStripe(publishableKey) : null),
    []
  );

  const options = useMemo(
    () => ({
      clientSecret,
      appearance: {
        theme: 'night' as const,
        variables: {
          colorPrimary: '#7ed99e',
          borderRadius: '12px',
        },
      },
    }),
    [clientSecret]
  );

  if (!publishableKey || !stripePromise) {
    return (
      <p className="text-sm text-destructive">
        Stripe publishable key is not configured. Add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to your
        environment.
      </p>
    );
  }

  return (
    <Elements stripe={stripePromise} options={options}>
      <CheckoutForm
        amount={amount}
        onSuccess={onSuccess}
        onCancel={onCancel}
        onError={onError}
      />
    </Elements>
  );
}
