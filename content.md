---
title: State machines for Effect apps
description: A setup for fullstack Effect apps where XState v6 decides what happens next and Effect carries it out. One piece of code is the behaviour, the drawing and the checks.
---

# State machines for Effect apps

XState decides what happens next. Effect makes it happen.

<!-- figure: stack -->

| Layer    | Built with                  | Job                     |
| -------- | --------------------------- | ----------------------- |
| Views    | Effect UI and Effect Native | Show the state          |
| Logic    | Effect 4                    | Carry out the actions   |
| Machines | XState 6 (beta)             | Decide what happens next |
| API      | Effect HttpApi              | Read and save           |
| Domain   | Effect Schema               | Types they all share    |

## Written once

Behaviour lives in the machines and nowhere else. The same code is run, drawn and checked.

<!-- figure: split -->

- Machine: `machine.ts`
  - Drawing: to look at and play
  - App: on the web and on phones
  - Checks: rules that must hold

## Four words

<!-- figure: path -->

| Name     | Says                    |
| -------- | ----------------------- |
| `State`  | What’s going on         |
| `Event`  | Something happened      |
| `Action` | What the app should do  |
| `State`  | What’s going on now     |
| `Result` | How it went             |
| `State`  | And so on               |

A result is an event too: the app reports back, and the machine decides again.

## Who does what

<!-- figure: loop -->

|       | XState                                         | Effect                               |
| ----- | ---------------------------------------------- | ------------------------------------ |
| Job   | Decides                                        | Does                                 |
| How   | State and event in, next state and actions out | Saves, fetches, navigates, tells the user |
| Sends | `Action`                                       | `Result`                             |
| Never | Touches the network                            | Chooses what happens next            |

The machine is never started. It’s a pure function the app asks.

```ts
const [next, effects] = transition(machine, snapshot, event)
```

## An example: creating a recipe

In a recipe app, a Chef writes a recipe and creates it. First, say what can happen.

```ts
export const creatingRecipeMachine = createMachine({
  id: "creatingRecipe",
  schemas: {
    events: {
      ChefWrites: types<{}>(),
      ChefCreates: types<{}>(),
      CreateSucceeded: types<{}>(),
      CreateFailed: types<{}>(),
      ChefStartsAnother: types<{}>(),
    },
    emitted: {
      CreateRecipe: types<{}>(),
      OpenRecipe: types<{}>(),
      OpenForm: types<{}>(),
      TellChef: types<{ notice: "CouldNotCreate" }>(),
    },
  },
  initial: "emptyForm",
  states: { … },
})
```

## Then, what happens when

Choose what happens, or use the app. The drawing, the code and the app move together.

<!-- figure: play -->

```ts
emptyForm: {
  on: {
    ChefWrites: () => ({ target: "writingRecipe" }),
  },
},
writingRecipe: {
  on: {
    ChefCreates: (_, enq) => {
      enq.emit({ type: "CreateRecipe" })
      return { target: "creating" }
    },
  },
},
creating: {
  on: {
    CreateSucceeded: (_, enq) => {
      enq.emit({ type: "OpenRecipe" })
      return { target: "recipeCreated" }
    },
    CreateFailed: (_, enq) => {
      enq.emit({ type: "TellChef", notice: "CouldNotCreate" })
      return { target: "couldNotCreate" }
    },
  },
},
recipeCreated: {
  on: {
    ChefStartsAnother: (_, enq) => {
      enq.emit({ type: "OpenForm" })
      return { target: "emptyForm" }
    },
  },
},
couldNotCreate: {
  on: {
    ChefCreates: (_, enq) => {
      enq.emit({ type: "CreateRecipe" })
      return { target: "creating" }
    },
  },
},
```

The drawing is made from this code. An action is what the machine emits.

## The view asks the machine

A button works when its event means something in the state. No flags to keep in step.

<!-- figure: buttons -->

| State            | `ChefCreates` | Button        |
| ---------------- | ------------- | ------------- |
| `emptyForm`      | No            | Create recipe |
| `writingRecipe`  | Yes           | Create recipe |
| `creating`       | No            | Creating …    |
| `couldNotCreate` | Yes           | Create recipe |

## Effect carries it out

Each action becomes a command, and its result goes back as an event.

```ts
// An action from the machine
switch (action.type) {
  case "CreateRecipe":
    return create(form)
  case "OpenRecipe":
    return goTo("recipe")
  case "OpenForm":
    return goTo("form")
  case "TellChef":
    return tell(action.notice)
}

// The command
const create = (form) =>
  CreateRecipe.make({ payload: form }).pipe(
    Command.match({
      onSuccess: () => Message.SucceededCreate(),
      onFailure: () => Message.FailedCreate(),
    }),
  )

// The result, back to the machine
SucceededCreate: () => send({ type: "CreateSucceeded" }),
FailedCreate: () => send({ type: "CreateFailed" }),
```

## Small machines, together

Each machine looks after one thing. With an image on its way, creating waits for the upload.

<!-- figure: lanes -->

|                 | Before           | `ChefCreates`     | `UploadSucceeded` | `CreateSucceeded` |
| --------------- | ---------------- | ----------------- | ----------------- | ----------------- |
| Uploading image | `uploadingImage` | `uploadingImage`  | `imageUploaded`   | `imageUploaded`   |
| Creating recipe | `writingRecipe`  | `waitingForImage` | `creating`        | `recipeCreated`   |
| The app         |                  |                   | `CreateRecipe`    | `OpenRecipe`      |

## Rules that always hold

A script tries every event in every state, and fails if a rule is broken.

<!-- figure: rules -->

- An empty recipe can’t be created
- A recipe is never created twice
- After a failure, the Chef can try again

```ts
{
  requirement: "A recipe is never created twice",
  holds: ({ from, event }) =>
    from !== "creating" || event !== "ChefCreates",
}
```

## Building with it

<!-- figure: steps -->

1. Name what can happen: states, events and actions
2. Write the machine: one small file for each thing it looks after
3. Draw and check it: play it, and add the rules it must keep
4. Carry out the actions: one Effect command for each

Never decide in a view. If a name needs a comment, change the name.
