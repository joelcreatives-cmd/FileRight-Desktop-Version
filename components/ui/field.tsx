"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * Associates a <Label> with its form control for accessibility without forcing
 * every call site to hand-wire `htmlFor`/`id`. Wrap a label + single control in
 * <Field> and the contained <Label> and <Input>/<Textarea> automatically share a
 * generated id (so clicking the label focuses the input, and screen readers
 * announce the field name). Pass an explicit `htmlFor`/`id` to override.
 */
const FieldIdContext = React.createContext<string | undefined>(undefined)

export function useFieldId(): string | undefined {
  return React.useContext(FieldIdContext)
}

function Field({ className, ...props }: React.ComponentProps<"div">) {
  const id = React.useId()
  return (
    <FieldIdContext.Provider value={id}>
      <div data-slot="field" className={cn("space-y-1.5", className)} {...props} />
    </FieldIdContext.Provider>
  )
}

export { Field }
