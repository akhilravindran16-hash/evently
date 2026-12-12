"use client";
import dynamic from "next/dynamic";
export const LazyMap = dynamic(() => import("./map"), { ssr: false, loading: () => <div className="skeleton h-full w-full" /> });
