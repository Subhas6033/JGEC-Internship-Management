import { randomUUID } from "node:crypto";
import { NOC } from "../models/noc.models.js";
import { APIERR } from "./helper.utils.js";

export const acquireNocDispatchLock = async (noc) => {
  const token = randomUUID();

  const filter = noc.groupKey
    ? {
        groupKey: noc.groupKey,
        groupAnchor: true,
      }
    : {
        _id: noc._id,
        groupKey: null,
      };

  const locked = await NOC.findOneAndUpdate(
    {
      ...filter,
      status: "generated",
      dispatchInProgress: {
        $ne: true,
      },
    },
    {
      $set: {
        dispatchInProgress: true,
        dispatchStartedAt: new Date(),
        dispatchToken: token,
      },
    },
    {
      returnDocument: "after",
    },
  );

  if (!locked) {
    throw new APIERR(
      409,
      "NOC generation or dispatch is currently in progress. Please retry.",
    );
  }

  return {
    nocId: locked._id,
    token,
  };
};

export const releaseNocDispatchLock = async ({ nocId, token }) => {
  if (!nocId || !token) {
    return;
  }

  await NOC.updateOne(
    {
      _id: nocId,
      dispatchToken: token,
    },
    {
      $set: {
        dispatchInProgress: false,
        dispatchStartedAt: null,
        dispatchToken: null,
      },
    },
  );
};
