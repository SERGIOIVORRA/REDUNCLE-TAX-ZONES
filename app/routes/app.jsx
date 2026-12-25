import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { authenticate } from "../shopify.server";
import { loadBilling, syncBillingAccess } from "../billing.server.js";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  try {
    const billing = await loadBilling(admin);
    await syncBillingAccess(admin);

    return {
      // eslint-disable-next-line no-undef
      apiKey: process.env.SHOPIFY_API_KEY || "",
      billingError: null,
      paid: billing.paid,
    };
  } catch (error) {
    return {
      // eslint-disable-next-line no-undef
      apiKey: process.env.SHOPIFY_API_KEY || "",
      billingError: error instanceof Error ? error.message : "Shopify no respondió al consultar el plan.",
      paid: false,
    };
  }
};

export default function App() {
  const { apiKey } = useLoaderData();

  return (
    <AppProvider apiKey={apiKey}>
      <s-app-nav>
        <s-link href="/app">Inicio</s-link>
        <s-link href="/app/planes">Planes</s-link>
      </s-app-nav>
      <Outlet />
    </AppProvider>
  );
}

export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
