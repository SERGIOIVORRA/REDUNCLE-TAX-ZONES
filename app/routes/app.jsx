import { Outlet, redirect, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { authenticate } from "../shopify.server";
import { loadBilling, syncBillingAccess } from "../billing.server.js";

function isPlansPath(pathname) {
  return pathname === "/app/planes" || pathname.startsWith("/app/planes/");
}

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const url = new URL(request.url);

  try {
    const billing = await loadBilling(admin);
    await syncBillingAccess(admin);
    if (!billing.paid && !isPlansPath(url.pathname)) {
      throw redirect(`/app/planes${url.search}`);
    }

    return {
      // eslint-disable-next-line no-undef
      apiKey: process.env.SHOPIFY_API_KEY || "",
      billingError: null,
      paid: billing.paid,
    };
  } catch (error) {
    if (error instanceof Response) throw error;
    if (!isPlansPath(url.pathname)) {
      throw redirect(`/app/planes${url.search}`);
    }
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
