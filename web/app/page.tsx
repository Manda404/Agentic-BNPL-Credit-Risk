import { Suspense } from "react";
import Account, { AccountPlaceholder } from "@/components/Account";
import Workspace from "@/components/Workspace";

// The workspace shell is static; only the signed-in name waits for the request.
export default function Home() {
  return (
    <Workspace
      account={
        <Suspense fallback={<AccountPlaceholder />}>
          <Account />
        </Suspense>
      }
    />
  );
}
