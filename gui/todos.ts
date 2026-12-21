export const rpcID = "project-todos"

export type Todo = {
  id: string
  title: string
  details?: string
  completed: boolean
}

export type TodoList = {
  projectKey: string
  todos: Todo[]
}

export type NewTodo = {
  id: string
  title: string
}

export type TodoEdit = NewTodo & {
  details: string
}

export type TodoCompletion = {
  id: string
  completed: boolean
}

export type TodoMove = {
  id: string
  targetID: string
  placement: "before" | "after"
}
