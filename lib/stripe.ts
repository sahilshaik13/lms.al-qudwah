// Simple Stripe client for loading Stripe.js
export const loadStripe = async (publishableKey: string) => {
  return new Promise<any>((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://js.stripe.com/v3/';
    script.onload = () => {
      const stripe = (window as any).Stripe(publishableKey);
      resolve(stripe);
    };
    document.head.appendChild(script);
  });
};
