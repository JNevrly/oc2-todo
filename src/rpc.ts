import { Rpc } from "@opencode/plugin/rpc"
import { rpcID } from "../gui/todos.ts"

const id = { type: "string", minLength: 1, maxLength: 80 } as const
const title = { type: "string", minLength: 1, maxLength: 250 } as const
const details = { type: "string", maxLength: 4000 } as const
const completed = { type: "boolean" } as const
const projectKey = { type: "string" } as const
const empty = { type: "object", additionalProperties: false } as const
const invalidTitle = { invalid_title: empty } as const
const notFound = { not_found: empty } as const
const todo = {
  type: "object",
  properties: { id, title, details, completed },
  required: ["id", "title", "completed"],
  additionalProperties: false,
} as const

export const ProjectTodos = Rpc.define({
  id: rpcID,
  methods: {
    list: {
      input: empty,
      output: {
        type: "object",
        properties: { projectKey, todos: { type: "array", items: todo } },
        required: ["projectKey", "todos"],
        additionalProperties: false,
      },
    },
    add: {
      input: {
        type: "object",
        properties: { id, title },
        required: ["id", "title"],
        additionalProperties: false,
      },
      output: empty,
      errors: invalidTitle,
    },
    edit: {
      input: {
        type: "object",
        properties: { id, title, details },
        required: ["id", "title", "details"],
        additionalProperties: false,
      },
      output: empty,
      errors: { ...invalidTitle, ...notFound },
    },
    setCompleted: {
      input: {
        type: "object",
        properties: { id, completed },
        required: ["id", "completed"],
        additionalProperties: false,
      },
      output: empty,
      errors: notFound,
    },
    move: {
      input: {
        type: "object",
        properties: { id, targetID: id, placement: { type: "string", enum: ["before", "after"] } },
        required: ["id", "targetID", "placement"],
        additionalProperties: false,
      },
      output: empty,
      errors: { ...notFound, different_sections: empty },
    },
    remove: {
      input: {
        type: "object",
        properties: { id },
        required: ["id"],
        additionalProperties: false,
      },
      output: empty,
    },
  },
  events: {
    changed: {
      schema: {
        type: "object",
        properties: { projectKey },
        required: ["projectKey"],
        additionalProperties: false,
      },
    },
  },
})
